extends Area3D
## Titan kafasının arkasındaki ense hitbox'ı (NapeHitbox).
## Yalnızca yeterli hızda (min_slash_speed) kesildiğinde Titan yenilir.

@export var min_slash_speed: float = 22.0
@export var warn_cooldown: float = 1.0

var _titan: Node
var _warn_timer: float = 0.0


func _ready() -> void:
	_titan = get_parent()
	body_entered.connect(_on_body_entered)
	area_entered.connect(_on_area_entered)


func _process(delta: float) -> void:
	if _warn_timer > 0.0:
		_warn_timer = max(0.0, _warn_timer - delta)


func _on_body_entered(body: Node3D) -> void:
	if body.is_in_group("player"):
		_evaluate_hit(body)


func _on_area_entered(area: Area3D) -> void:
	var owner_node := area.get_parent()
	if owner_node != null and owner_node.is_in_group("player"):
		_evaluate_hit(owner_node)


func _evaluate_hit(player: Node) -> void:
	if _titan == null or bool(_titan.get("is_defeated")):
		return

	var impact_speed := 0.0
	if player.has_method("get_speed"):
		impact_speed = float(player.call("get_speed"))

	if impact_speed >= min_slash_speed:
		var blade_tangent := Vector3(1.0, 0.25, 0.0).normalized()
		if player is CharacterBody3D and (player as CharacterBody3D).velocity.length_squared() > 0.1:
			blade_tangent = (player as CharacterBody3D).velocity.normalized()
		var hit_normal := (global_position - _titan.global_position).normalized()
		if hit_normal.length_squared() < 0.01:
			hit_normal = Vector3.BACK

		if player.has_method("trigger_hit_stop"):
			player.call("trigger_hit_stop", 0.075, 0.12)
		if player.has_method("add_camera_trauma"):
			player.call("add_camera_trauma", 0.72)

		if _titan.has_method("defeat_directional"):
			_titan.call("defeat_directional", impact_speed, blade_tangent, hit_normal)
		elif _titan.has_method("defeat"):
			_titan.call("defeat", impact_speed)
	elif _warn_timer <= 0.0:
		_warn_timer = warn_cooldown
		if player.has_method("notify_low_speed_hit"):
			player.call("notify_low_speed_hit", impact_speed)
