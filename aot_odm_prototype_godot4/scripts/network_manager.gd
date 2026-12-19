extends Node
## Godot 4.8 ENet Çok Oyunculu (Multiplayer) Yöneticisi (Autoload).
## Hem tek oyunculu hem Host/Join oturumlarını, Titan kesim senkronizasyonunu
## ve oyuncu skor tablosunu tek merkezden yönetir.

signal peers_changed(players_dict: Dictionary)
signal connection_status_changed(message: String, is_error: bool)
signal remote_titan_defeated(titan_name: String, killer_peer_id: int, impact_speed: float)

const DEFAULT_PORT: int = 7777
const MAX_PLAYERS: int = 8

var local_player_name: String = "İzci"
var selected_shifter_id: String = "attack" # attack, beast, armored, female, colossal
var selected_titan_count: int = 12
var map_seed: int = 1845
var active_chunk_radius: int = 3
var mouse_sensitivity: float = 0.0024

var is_multiplayer_session: bool = false
var players: Dictionary = {} # peer_id -> { "name": String, "kills": int }

var _peer: ENetMultiplayerPeer = null


func _ready() -> void:
	multiplayer.peer_connected.connect(_on_peer_connected)
	multiplayer.peer_disconnected.connect(_on_peer_disconnected)
	multiplayer.connected_to_server.connect(_on_connected_to_server)
	multiplayer.connection_failed.connect(_on_connection_failed)
	multiplayer.server_disconnected.connect(_on_server_disconnected)


func is_online() -> bool:
	return is_multiplayer_session and multiplayer.has_multiplayer_peer()


func is_host_or_offline() -> bool:
	if not is_online():
		return true
	return multiplayer.is_server()


func get_local_peer_id() -> int:
	if not is_online():
		return 1
	return multiplayer.get_unique_id()


func start_singleplayer() -> void:
	_close_peer()
	is_multiplayer_session = false
	players.clear()
	players[1] = { "name": local_player_name, "kills": 0 }
	peers_changed.emit(players)
	connection_status_changed.emit("Tek oyunculu başlatılıyor...", false)
	get_tree().change_scene_to_file("res://scenes/main.tscn")


func host_game(port: int = DEFAULT_PORT, max_clients: int = MAX_PLAYERS) -> Error:
	_close_peer()
	_peer = ENetMultiplayerPeer.new()
	var err := _peer.create_server(port, clampi(max_clients, 2, 16))
	if err != OK:
		_peer = null
		connection_status_changed.emit("Sunucu açılamadı (port %d hata: %d)." % [port, err], true)
		return err

	multiplayer.multiplayer_peer = _peer
	is_multiplayer_session = true
	players.clear()
	players[1] = { "name": local_player_name, "kills": 0 }
	peers_changed.emit(players)
	connection_status_changed.emit("Sunucu açıldı (port %d). Savaşa giriliyor..." % port, false)
	get_tree().change_scene_to_file("res://scenes/main.tscn")
	return OK


func join_game(address: String, port: int = DEFAULT_PORT) -> Error:
	_close_peer()
	var clean_addr := address.strip_edges()
	if clean_addr.is_empty():
		clean_addr = "127.0.0.1"

	_peer = ENetMultiplayerPeer.new()
	var err := _peer.create_client(clean_addr, port)
	if err != OK:
		_peer = null
		connection_status_changed.emit("Sunucuya bağlanılamadı (%s:%d)." % [clean_addr, port], true)
		return err

	multiplayer.multiplayer_peer = _peer
	is_multiplayer_session = true
	connection_status_changed.emit("%s:%d sunucusuna bağlanılıyor..." % [clean_addr, port], false)
	return OK


func leave_to_menu() -> void:
	_close_peer()
	is_multiplayer_session = false
	players.clear()
	Input.set_mouse_mode(Input.MOUSE_MODE_VISIBLE)
	get_tree().change_scene_to_file("res://scenes/main_menu.tscn")


func report_titan_kill(titan_name: String, impact_speed: float) -> void:
	var my_id := get_local_peer_id()
	if is_online():
		_rpc_sync_titan_kill.rpc(titan_name, my_id, impact_speed)
	else:
		_apply_titan_kill(titan_name, my_id, impact_speed)


@rpc("any_peer", "call_local", "reliable")
func _rpc_sync_titan_kill(titan_name: String, killer_peer_id: int, impact_speed: float) -> void:
	_apply_titan_kill(titan_name, killer_peer_id, impact_speed)


func _apply_titan_kill(titan_name: String, killer_peer_id: int, impact_speed: float) -> void:
	if not players.has(killer_peer_id):
		players[killer_peer_id] = { "name": "İzci #%d" % killer_peer_id, "kills": 0 }
	players[killer_peer_id]["kills"] = int(players[killer_peer_id]["kills"]) + 1
	peers_changed.emit(players)
	remote_titan_defeated.emit(titan_name, killer_peer_id, impact_speed)


func _on_peer_connected(peer_id: int) -> void:
	if multiplayer.is_server():
		_rpc_send_world_config.rpc_id(peer_id, map_seed, selected_titan_count)
	_rpc_register_player.rpc_id(peer_id, local_player_name)


func _on_peer_disconnected(peer_id: int) -> void:
	players.erase(peer_id)
	peers_changed.emit(players)


func _on_connected_to_server() -> void:
	var my_id := multiplayer.get_unique_id()
	players[my_id] = { "name": local_player_name, "kills": 0 }
	_rpc_register_player.rpc(local_player_name)
	connection_status_changed.emit("Bağlantı başarılı! Shiganshina'ya giriliyor...", false)
	get_tree().change_scene_to_file("res://scenes/main.tscn")


func _on_connection_failed() -> void:
	_close_peer()
	is_multiplayer_session = false
	connection_status_changed.emit("Bağlantı kurulamadı. IP ve port bilgisini kontrol edin.", true)


func _on_server_disconnected() -> void:
	leave_to_menu()
	connection_status_changed.emit("Sunucu bağlantısı kesildi.", true)


@rpc("any_peer", "call_local", "reliable")
func _rpc_register_player(player_name: String) -> void:
	var sender_id := multiplayer.get_remote_sender_id()
	if sender_id == 0:
		sender_id = get_local_peer_id()
	var safe_name := player_name.strip_edges()
	if safe_name.is_empty():
		safe_name = "İzci #%d" % sender_id
	var existing_kills := int(players.get(sender_id, {}).get("kills", 0))
	players[sender_id] = { "name": safe_name, "kills": existing_kills }
	peers_changed.emit(players)


@rpc("authority", "reliable")
func _rpc_send_world_config(seed_value: int, titan_count: int) -> void:
	map_seed = seed_value
	selected_titan_count = titan_count


func _close_peer() -> void:
	if _peer != null:
		_peer.close()
		_peer = null
	if multiplayer.has_multiplayer_peer():
		multiplayer.multiplayer_peer = null
