export type AppMode = 'title' | 'playing' | 'paused' | 'gameover';

export type StudioView = 'inspector' | 'sandbox';

export type RigPlaybackMode = 'tpose_broken' | 'animation_player' | 'animation_tree';

export type AnimationClipId =
  | 'idle_odm'
  | 'run_sprint'
  | 'hook_launch'
  | 'air_glide_boost'
  | 'swing_left_right'
  | 'spin_slash_nape'
  | 'blade_eject_reload'
  | 'landing_roll';

export type SideDirection = 'left' | 'right' | 'both';

export type TitanArchetype = 'attack' | 'armored' | 'beast' | 'female';

export type BoneName =
  | 'Hips'
  | 'Spine'
  | 'Chest'
  | 'Neck'
  | 'Head'
  | 'LeftShoulder'
  | 'LeftUpperArm'
  | 'LeftLowerArm'
  | 'LeftHand'
  | 'RightShoulder'
  | 'RightUpperArm'
  | 'RightLowerArm'
  | 'RightHand'
  | 'LeftUpperLeg'
  | 'LeftLowerLeg'
  | 'LeftFoot'
  | 'RightUpperLeg'
  | 'RightLowerLeg'
  | 'RightFoot';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BoneRotation {
  x: number;
  y: number;
  z: number;
}

export interface RigPose {
  hipOffset: Vec3;
  bones: Record<BoneName, BoneRotation>;
  rootYaw: number;
  leftBladeEjected: boolean;
  rightBladeEjected: boolean;
  slashArcActive: boolean;
}

export interface AnimationClipMeta {
  id: AnimationClipId;
  label: string;
  duration: number;
  loop: boolean;
  summary: string;
  keyBones: BoneName[];
  godotTrackCount: number;
}

export interface InspectorState {
  rigMode: RigPlaybackMode;
  activeClip: AnimationClipId;
  side: SideDirection;
  playing: boolean;
  speed: number;
  normalizedTime: number;
  showSkeleton: boolean;
  showAttachments: boolean;
  showNapeHitboxes: boolean;
  enableCapePhysics: boolean;
  reverseGrip: boolean;
  testBone: BoneName;
  testBoneEulerDeg: Vec3;
  focusedTitan: TitanArchetype | 'all';
}

export interface GrappleHookState {
  active: boolean;
  anchor: Vec3;
  tension: number;
  side: 'left' | 'right';
}

export interface TitanRuntimeInfo {
  id: string;
  archetype: TitanArchetype;
  name: string;
  hp: number;
  maxHp: number;
  defeated: boolean;
}

export interface SandboxHudSnapshot {
  speedMs: number;
  altitudeM: number;
  gasPct: number;
  bladeDurability: number;
  bladePairsLeft: number;
  leftHookActive: boolean;
  rightHookActive: boolean;
  activeState: AnimationClipId;
  grounded: boolean;
  titansRemaining: number;
  titansTotal: number;
  kills: number;
  elapsedSec: number;
  bestTimeSec: number | null;
  hitFlash: boolean;
  toastText: string;
}

export interface ChecklistItem {
  id: string;
  category: 'Rig & T-Poz' | 'Animasyonlar' | 'Ekipman & Fizik' | 'Titan & Materyal';
  title: string;
  detail: string;
}
