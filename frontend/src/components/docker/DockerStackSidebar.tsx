import type { FC } from 'react';
import { Box, Boxes, Layers, Server } from 'lucide-react';
import type { DockerStackDefinition, DockerStackSelection } from '../../utils/dockerStackClassifier';
import { countStackResources, STACK_ENV_STYLES } from '../../utils/dockerStackClassifier';
import type { DockerInventory } from '../../utils/dockerStackClassifier';

interface DockerStackSidebarProps {
  stacks: DockerStackDefinition[];
  selection: DockerStackSelection;
  onSelect: (id: DockerStackSelection) => void;
  inventory: DockerInventory;
  appsLoading: boolean;
}

const DockerStackSidebar: FC<DockerStackSidebarProps> = ({
  stacks,
  selection,
  onSelect,
  inventory,
  appsLoading,
}) => {
  const allCounts = countStackResources(inventory, stacks, 'all');
  const otherCounts = countStackResources(inventory, stacks, 'other');

  const itemClass = (active: boolean) =>
    `w-full text-left rounded-lg border px-3 py-2.5 transition ${
      active
        ? 'border-indigo-500/40 bg-indigo-500/10 text-slate-100'
        : 'border-slate-800/80 bg-slate-900/30 text-slate-400 hover:border-slate-700 hover:text-slate-200'
    }`;

  return (
    <aside className="lg:w-56 shrink-0 space-y-3">
      <div className="flex items-center gap-2 px-1">
        <Layers className="h-4 w-4 text-indigo-400" />
        <p className="text-[10px] font-mono uppercase tracking-wider text-slate-500">Stacks</p>
      </div>

      <button type="button" onClick={() => onSelect('all')} className={itemClass(selection === 'all')}>
        <div className="flex items-center gap-2">
          <Server className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          <span className="text-xs font-semibold truncate">All on host</span>
        </div>
        <p className="text-[10px] font-mono text-slate-500 mt-1 pl-5">
          {allCounts.containers}c · {allCounts.images}i · {allCounts.volumes}v · {allCounts.networks}n
        </p>
      </button>

      {appsLoading && (
        <p className="text-[10px] font-mono text-slate-600 px-1 animate-pulse">Loading app stacks…</p>
      )}

      {!appsLoading && stacks.length === 0 && (
        <p className="text-[10px] text-slate-500 px-1 leading-relaxed">
          Register applications with <code className="text-slate-400">composeConfig</code> linked to this host to
          classify stacks here.
        </p>
      )}

      <div className="space-y-1.5 max-h-[42vh] overflow-y-auto pr-0.5">
        {stacks.map((stack) => {
          const counts = countStackResources(inventory, stacks, stack.id);
          const active = selection === stack.id;
          return (
            <button
              key={stack.id}
              type="button"
              onClick={() => onSelect(stack.id)}
              className={itemClass(active)}
            >
              <div className="flex items-start gap-2 min-w-0">
                <Boxes className="h-3.5 w-3.5 shrink-0 text-indigo-400 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold truncate leading-tight">{stack.appName}</p>
                  <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                    <span
                      className={`text-[9px] font-mono font-bold uppercase px-1.5 py-0.5 rounded border ${STACK_ENV_STYLES[stack.stackEnv]}`}
                    >
                      {stack.stackEnv}
                    </span>
                    <span className="text-[9px] font-mono text-slate-600 truncate" title={stack.composeProject}>
                      {stack.composeProject}
                    </span>
                  </div>
                </div>
              </div>
              <p className="text-[10px] font-mono text-slate-500 mt-1.5 pl-5">
                {counts.containers}c · {counts.images}i · {counts.volumes}v · {counts.networks}n
              </p>
            </button>
          );
        })}
      </div>

      {stacks.length > 0 && (
        <button type="button" onClick={() => onSelect('other')} className={itemClass(selection === 'other')}>
          <div className="flex items-center gap-2">
            <Box className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="text-xs font-semibold">Other / unregistered</span>
          </div>
          <p className="text-[10px] font-mono text-slate-500 mt-1 pl-5">
            {otherCounts.containers}c · {otherCounts.images}i · {otherCounts.volumes}v · {otherCounts.networks}n
          </p>
        </button>
      )}
    </aside>
  );
};

export default DockerStackSidebar;
