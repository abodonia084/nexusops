import type { ApplicationResponse } from '../api/applications';
import type { Environment } from '../types';
import {
  AppDockerMatchContext,
  AppDockerResources,
  filterStackDockerResources,
} from './appDockerFilter';
import type { Container, DockerImage, DockerNetwork, DockerVolume } from '../types';

const STACK_ORDER: Environment[] = ['DEV', 'SIT', 'UAT', 'PROD'];

export type DockerStackSelection = 'all' | 'other' | string;

export interface DockerStackDefinition {
  id: string;
  label: string;
  appId: string;
  appName: string;
  stackEnv: Environment;
  composeProject: string;
  matchContext: AppDockerMatchContext;
}

export interface DockerInventory {
  containers: Container[];
  images: DockerImage[];
  volumes: DockerVolume[];
  networks: DockerNetwork[];
}

/** Build compose stacks from applications linked to the selected host. */
export function buildDockerStacksForServer(
  applications: ApplicationResponse[],
  serverId: string
): DockerStackDefinition[] {
  const stacks: DockerStackDefinition[] = [];

  for (const app of applications) {
    if (!app.serverIds?.includes(serverId)) continue;
    const compose = app.composeConfig ?? {};
    for (const [envKey, cfgRaw] of Object.entries(compose)) {
      if (!cfgRaw || typeof cfgRaw !== 'object' || Array.isArray(cfgRaw)) continue;
      const cfg = cfgRaw as Record<string, unknown>;
      const project = cfg.composeProject;
      if (typeof project !== 'string' || !project.trim()) continue;
      const stackEnv = envKey as Environment;
      stacks.push({
        id: `${app.id}:${envKey}`,
        label: `${app.name} · ${envKey}`,
        appId: app.id,
        appName: app.name,
        stackEnv,
        composeProject: project,
        matchContext: {
          name: app.name,
          tags: app.tags,
          composeConfig: { [envKey]: cfgRaw },
          artifactConfig: app.artifactConfig ?? null,
        },
      });
    }
  }

  return stacks.sort((a, b) => {
    const nameCmp = a.appName.localeCompare(b.appName);
    if (nameCmp !== 0) return nameCmp;
    return STACK_ORDER.indexOf(a.stackEnv) - STACK_ORDER.indexOf(b.stackEnv);
  });
}

export function filterInventoryForStack(
  inventory: DockerInventory,
  stack: DockerStackDefinition | null
): DockerInventory {
  if (!stack) return inventory;
  return filterStackDockerResources(
    {
      stackEnv: stack.stackEnv,
      composeProject: stack.composeProject,
      appName: stack.appName,
      matchContext: stack.matchContext,
    },
    inventory
  );
}

function resourceInStack(
  stack: DockerStackDefinition,
  inventory: DockerInventory,
  probe: (filtered: AppDockerResources) => boolean
): boolean {
  return probe(
    filterStackDockerResources(
      {
        stackEnv: stack.stackEnv,
        composeProject: stack.composeProject,
        appName: stack.appName,
        matchContext: stack.matchContext,
      },
      inventory
    )
  );
}

export function containerBelongsToStack(
  container: Container,
  stack: DockerStackDefinition
): boolean {
  return resourceInStack(stack, { containers: [container], images: [], volumes: [], networks: [] }, (f) =>
    f.containers.some((c) => c.name === container.name)
  );
}

export function imageBelongsToStack(image: DockerImage, stack: DockerStackDefinition): boolean {
  return resourceInStack(stack, { containers: [], images: [image], volumes: [], networks: [] }, (f) =>
    f.images.some((i) => i.id === image.id && i.tag === image.tag)
  );
}

export function volumeBelongsToStack(volume: DockerVolume, stack: DockerStackDefinition): boolean {
  return resourceInStack(stack, { containers: [], images: [], volumes: [volume], networks: [] }, (f) =>
    f.volumes.some((v) => v.name === volume.name)
  );
}

export function networkBelongsToStack(network: DockerNetwork, stack: DockerStackDefinition): boolean {
  return resourceInStack(stack, { containers: [], images: [], volumes: [], networks: [network] }, (f) =>
    f.networks.some((n) => n.name === network.name)
  );
}

export function filterInventoryForOtherStacks(
  inventory: DockerInventory,
  stacks: DockerStackDefinition[]
): DockerInventory {
  if (stacks.length === 0) return inventory;

  return {
    containers: inventory.containers.filter(
      (c) => !stacks.some((s) => containerBelongsToStack(c, s))
    ),
    images: inventory.images.filter((img) => !stacks.some((s) => imageBelongsToStack(img, s))),
    volumes: inventory.volumes.filter((vol) => !stacks.some((s) => volumeBelongsToStack(vol, s))),
    networks: inventory.networks.filter((net) => !stacks.some((s) => networkBelongsToStack(net, s))),
  };
}

export function resolveStackSelection(
  stacks: DockerStackDefinition[],
  selection: DockerStackSelection
): DockerStackDefinition | null | 'other' {
  if (selection === 'all') return null;
  if (selection === 'other') return 'other';
  return stacks.find((s) => s.id === selection) ?? null;
}

export function countStackResources(
  inventory: DockerInventory,
  stacks: DockerStackDefinition[],
  selection: DockerStackSelection
): { containers: number; images: number; volumes: number; networks: number } {
  let scoped: DockerInventory;
  const resolved = resolveStackSelection(stacks, selection);
  if (resolved === 'other') {
    scoped = filterInventoryForOtherStacks(inventory, stacks);
  } else if (resolved === null) {
    scoped = inventory;
  } else {
    scoped = filterInventoryForStack(inventory, resolved);
  }
  return {
    containers: scoped.containers.length,
    images: scoped.images.length,
    volumes: scoped.volumes.length,
    networks: scoped.networks.length,
  };
}

export function applyStackSelection(
  inventory: DockerInventory,
  stacks: DockerStackDefinition[],
  selection: DockerStackSelection
): DockerInventory {
  const resolved = resolveStackSelection(stacks, selection);
  if (resolved === 'other') return filterInventoryForOtherStacks(inventory, stacks);
  if (resolved === null) return inventory;
  return filterInventoryForStack(inventory, resolved);
}

export const STACK_ENV_STYLES: Record<Environment, string> = {
  DEV: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  SIT: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  UAT: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  PROD: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};
