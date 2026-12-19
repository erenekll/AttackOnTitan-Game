extends Node3D
## Oyun oturum yöneticisi: Çok oyunculu oyuncu spawn/despawn, çoğaltılmış
## Titan dalgası üretimi (Normal, Anormal, Hızlı Küçük) ve harita senkronizasyonu.

@export var player_scene: PackedScene = preload("res://scenes/player.tscn")
@export var titan_scene: PackedScene = preload("res://scenes/titan.tscn")

@onready var players_root: Node3D = $Players
@onready var titans_root: Node3D = $Titans
@onready var world_streamer: Node3D = $WorldStreamer


func _ready() -> void:
	if world_streamer != null:
		world_streamer.set("map_seed", NetworkManager.map_seed)
		world_streamer.set("active_chunk_radius", NetworkManager.active_chunk_radius)

	_spawn_titans(NetworkManager.selected_titan_count, NetworkManager.map_seed)

	if NetworkManager.is_online():
		multiplayer.peer_connected.connect(_on_peer_connected)
		multiplayer.peer_disconnected.connect(_on_peer_disconnected)
		_spawn_player_for_peer(NetworkManager.get_local_peer_id())
		for peer_id in multiplayer.get_peers():
			_spawn_player_for_peer(peer_id)
	else:
		_spawn_player_for_peer(1)

	NetworkManager.remote_titan_defeated.connect(_on_remote_titan_defeated)


func _on_peer_connected(peer_id: int) -> void:
	_spawn_player_for_peer(peer_id)


func _on_peer_disconnected(peer_id: int) -> void:
	var existing := players_root.get_node_or_null("Player_%d" % peer_id)
	if existing != null:
		existing.queue_free()


func _spawn_player_for_peer(peer_id: int) -> void:
	var node_name := "Player_%d" % peer_id
	if players_root.get_node_or_null(node_name) != null:
		return
	var p := player_scene.instantiate() as CharacterBody3D
	p.name = node_name
	p.set_multiplayer_authority(peer_id)
	var ring_idx := (peer_id % 8)
	var spawn_x := float((ring_idx - 1) * 4.0) if peer_id != 1 else 0.0
	var spawn_z := 14.0 + float((ring_idx / 4) * 4.0)
	p.position = Vector3(spawn_x, 0.25, spawn_z)
	players_root.add_child(p)


const CUSTOM_ASSETS := preload("res://scripts/custom_asset_config.gd")


func _spawn_titans(total_count: int, seed_value: int) -> void:
	for child in titans_root.get_children():
		child.queue_free()

	var rng := RandomNumberGenerator.new()
	rng.seed = seed_value + 911
	var count := clampi(total_count, 3, 24)

	for i in range(count):
		var angle := (TAU * float(i) / float(count)) + rng.randf_range(-0.18, 0.18)
		var dist := rng.randf_range(44.0, 178.0)
		# İlk 3 Titan başlangıç koridorunda 3 farklı varyantı (15m Ağır, 15m Saf, 5-7m Küçük) gösterir
		var pos := Vector3(cos(angle) * dist, 0.0, sin(angle) * dist)
		if i == 0:
			pos = Vector3(-16.0, 0.0, -44.0)
		elif i == 1:
			pos = Vector3(16.0, 0.0, -48.0)
		elif i == 2:
			pos = Vector3(0.0, 0.0, -34.0)

		var t := titan_scene.instantiate() as CharacterBody3D
		t.name = "Titan_%02d" % (i + 1)
		t.position = pos
		t.rotation.y = rng.randf_range(0.0, TAU)
		if t.has_method("configure_variant"):
			var variant_idx := i % 3
			var target_h: float = CUSTOM_ASSETS.TITAN_PURE_TARGET_HEIGHT
			if variant_idx == 0:
				target_h = CUSTOM_ASSETS.TITAN_HEAVY_TARGET_HEIGHT
			elif variant_idx == 2:
				target_h = rng.randf_range(CUSTOM_ASSETS.TITAN_FAST_MIN_HEIGHT, CUSTOM_ASSETS.TITAN_FAST_MAX_HEIGHT)
			t.call("configure_variant", variant_idx, target_h)
		titans_root.add_child(t)


func _on_remote_titan_defeated(titan_name: String, _killer_peer_id: int, impact_speed: float) -> void:
	var t := titans_root.get_node_or_null(titan_name)
	if t != null and t.has_method("apply_synced_defeat"):
		t.call("apply_synced_defeat", impact_speed)
