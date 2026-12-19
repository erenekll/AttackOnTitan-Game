import { ChevronRight } from 'lucide-react';

interface TreeNodeItem {
  name: string;
  nodeType: string;
  note?: string;
  targetFile?: string;
  children?: TreeNodeItem[];
}

const PLAYER_TREE: TreeNodeItem = {
  name: 'Player',
  nodeType: 'CharacterBody3D',
  note: 'player_controller.gd',
  targetFile: 'scripts/player_controller.gd',
  children: [
    { name: 'CollisionShape3D', nodeType: 'CapsuleShape3D', note: '1.75m kapsül' },
    {
      name: 'CameraPivot',
      nodeType: 'SpringArm3D',
      note: 'spring_length = 5.6',
      targetFile: 'scenes/player.tscn',
      children: [{ name: 'Camera3D', nodeType: 'Camera3D', note: 'FOV 75° → 95°' }],
    },
    {
      name: 'ModelPivot',
      nodeType: 'Node3D',
      note: 'custom_asset_config.gd',
      targetFile: 'scripts/custom_asset_config.gd',
      children: [
        {
          name: 'PlaceholderRig',
          nodeType: 'Node3D',
          note: 'MeshInstance3D parçaları',
          targetFile: 'scenes/placeholder_character.tscn',
        },
        { name: 'BoostParticles', nodeType: 'CPUParticles3D', note: 'Gaz buharı' },
      ],
    },
    { name: 'LeftHookRay', nodeType: 'RayCast3D', note: 'Q tuşu' },
    { name: 'RightHookRay', nodeType: 'RayCast3D', note: 'Sağ Tık / E' },
    {
      name: 'RopeRenderer',
      nodeType: 'MeshInstance3D',
      note: 'ImmediateMesh halat',
      targetFile: 'scripts/rope_renderer.gd',
    },
    { name: 'SlashHitbox', nodeType: 'Area3D', note: '3’lü Kombo / Kasırga menzili' },
    { name: 'AnimationPlayer', nodeType: 'AnimationPlayer', note: '5 prosedürel klip' },
    {
      name: 'AnimationTree',
      nodeType: 'AnimationTree',
      note: 'animation_controller.gd',
      targetFile: 'scripts/animation_controller.gd',
    },
  ],
};

const TITAN_TREE: TreeNodeItem = {
  name: 'Titan',
  nodeType: 'CharacterBody3D',
  note: 'titan.gd',
  targetFile: 'scripts/titan.gd',
  children: [
    { name: 'BodyCollision', nodeType: 'CapsuleShape3D', note: '15m / 5–7m dinamik' },
    {
      name: 'Visuals',
      nodeType: 'Node3D',
      note: 'titan_materials.gd',
      targetFile: 'scripts/titan_materials.gd',
      children: [
        { name: 'TorsoMesh', nodeType: 'MeshInstance3D' },
        { name: 'HeadMesh', nodeType: 'MeshInstance3D', children: [{ name: 'HairMesh', nodeType: 'MeshInstance3D' }] },
        { name: 'LeftArmMesh / RightArmMesh', nodeType: 'MeshInstance3D' },
        { name: 'LeftLegMesh / RightLegMesh', nodeType: 'MeshInstance3D' },
        { name: 'NapeMarkerMesh', nodeType: 'MeshInstance3D', note: 'Kırmızı zayıf nokta' },
      ],
    },
    {
      name: 'NapeHitbox',
      nodeType: 'Area3D',
      note: '≥ 22 m/s · nape_hitbox.gd',
      targetFile: 'scripts/nape_hitbox.gd',
      children: [{ name: 'CollisionShape3D', nodeType: 'BoxShape3D' }],
    },
    { name: 'DefeatParticles', nodeType: 'CPUParticles3D', note: 'Buhar efekti' },
  ],
};

function TreeBranch({
  node,
  depth,
  onSelectFile,
}: {
  node: TreeNodeItem;
  depth: number;
  onSelectFile: (path: string) => void;
}) {
  return (
    <li>
      <div
        className="flex items-center justify-between gap-3 py-1.5 pr-2 text-sm hover:bg-[#19212A] transition-colors rounded"
        style={{ paddingLeft: `${depth * 18 + 8}px` }}
      >
        <div className="flex items-center gap-2 min-w-0">
          {depth > 0 && <span className="text-[#3C4B5A] select-none font-mono text-xs">└</span>}
          <span className="font-mono text-[13px] font-medium text-[#E8EEF3] truncate">{node.name}</span>
          <span className="text-xs text-[#7D90A3] whitespace-nowrap">{node.nodeType}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {node.targetFile ? (
            <button
              type="button"
              onClick={() => onSelectFile(node.targetFile!)}
              className="inline-flex items-center gap-1 text-xs text-[#4CC093] hover:text-[#7AD4B1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{node.note ?? node.targetFile}</span>
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : (
            node.note && <span className="text-xs text-[#6B7E91] whitespace-nowrap">{node.note}</span>
          )}
        </div>
      </div>

      {node.children && (
        <ul>
          {node.children.map((child) => (
            <TreeBranch
              key={`${node.name}-${child.name}`}
              node={child}
              depth={depth + 1}
              onSelectFile={onSelectFile}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

export function SceneHierarchy({ onOpenFile }: { onOpenFile: (path: string) => void }) {
  return (
    <section id="hiyerarsi" className="scroll-mt-16 py-16 border-t border-[#222B35]">
      <div className="max-w-7xl mx-auto px-6">
        <div className="max-w-2xl mb-10">
          <p className="text-xs font-medium tracking-wide text-[#4CC093] mb-2">Sahne Mimarisi</p>
          <h2 className="text-2xl md:text-3xl font-semibold tracking-tight text-[#F0F5F9]">
            İki çekirdek sahne hiyerarşisi
          </h2>
          <p className="mt-3 text-sm md:text-base text-[#96A7B8] leading-relaxed">
            Tüm düğümler doğrudan Godot 4.8 sahne dosyalarında tanımlıdır. Herhangi bir bağlı scripte
            tıklayarak aşağıdaki dosya gezgininde kaynak kodunu açabilirsiniz.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
          <div className="bg-[#141A20] border border-[#242E38] rounded-xl p-6 flex flex-col">
            <div className="flex items-baseline justify-between gap-4 pb-4 mb-3 border-b border-[#222B35]">
              <h3 className="text-base font-semibold text-[#F0F5F9]">scenes/player.tscn</h3>
              <span className="text-xs text-[#7D90A3] font-mono">12 düğüm</span>
            </div>
            <ul className="space-y-0.5 flex-1">
              <TreeBranch node={PLAYER_TREE} depth={0} onSelectFile={onOpenFile} />
            </ul>
          </div>

          <div className="bg-[#141A20] border border-[#242E38] rounded-xl p-6 flex flex-col">
            <div className="flex items-baseline justify-between gap-4 pb-4 mb-3 border-b border-[#222B35]">
              <h3 className="text-base font-semibold text-[#F0F5F9]">scenes/titan.tscn</h3>
              <span className="text-xs text-[#7D90A3] font-mono">15m / 15m / 5–7m</span>
            </div>
            <ul className="space-y-0.5 flex-1">
              <TreeBranch node={TITAN_TREE} depth={0} onSelectFile={onOpenFile} />
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
