import type { ComponentDefinition, ComponentPort } from './types';

const power: ComponentDefinition = {
  kind: 'power',
  behavior: 'source',
  ports: [
    { id: 'plus', role: 'source', label: '+' },
    { id: 'minus', role: 'sink', label: '-' },
  ],
};

const ground: ComponentDefinition = {
  kind: 'ground',
  behavior: 'sink',
  ports: [{ id: 'gnd', role: 'sink', label: 'GND' }],
};

const relay: ComponentDefinition = {
  kind: 'relay',
  behavior: 'relay',
  ports: [
    { id: '30', role: 'input', label: '30' },
    { id: '85', role: 'control', label: '85' },
    { id: '87', role: 'output', label: '87' },
    { id: '86', role: 'control', label: '86' },
  ],
};

const fuse: ComponentDefinition = {
  kind: 'fuse',
  behavior: 'fuse',
  ports: [
    { id: 'in', role: 'input', label: 'IN' },
    { id: 'out', role: 'output', label: 'OUT' },
  ],
};

const lamp: ComponentDefinition = {
  kind: 'lamp',
  behavior: 'lamp',
  ports: [
    { id: 'in', role: 'input', label: 'IN' },
    { id: 'out', role: 'output', label: 'OUT' },
  ],
};

const switchNode: ComponentDefinition = {
  kind: 'switch',
  behavior: 'switch',
  ports: [
    { id: 'in', role: 'input', label: 'IN' },
    { id: 'out', role: 'output', label: 'OUT' },
    { id: 'ctl', role: 'control', label: 'CTL' },
  ],
};

const splitter: ComponentDefinition = {
  kind: 'splitter',
  behavior: 'splitter',
  ports: [
    { id: 'in', role: 'input', label: 'IN' },
    { id: 'out1', role: 'output', label: 'OUT 1' },
    { id: 'out2', role: 'output', label: 'OUT 2' },
    { id: 'out3', role: 'output', label: 'OUT 3' },
  ],
};

const andNode: ComponentDefinition = {
  kind: 'AND',
  behavior: 'logic',
  logicNode: 'AND',
  ports: [
    { id: 'a', role: 'input', label: 'A' },
    { id: 'b', role: 'input', label: 'B' },
    { id: 'out', role: 'output', label: 'OUT' },
  ],
};

const orNode: ComponentDefinition = {
  kind: 'OR',
  behavior: 'logic',
  logicNode: 'OR',
  ports: [
    { id: 'a', role: 'input', label: 'A' },
    { id: 'b', role: 'input', label: 'B' },
    { id: 'out', role: 'output', label: 'OUT' },
  ],
};

const notNode: ComponentDefinition = {
  kind: 'NOT',
  behavior: 'logic',
  logicNode: 'NOT',
  ports: [
    { id: 'in', role: 'input', label: 'IN' },
    { id: 'out', role: 'output', label: 'OUT' },
  ],
};

const ifNode: ComponentDefinition = {
  kind: 'IF',
  behavior: 'logic',
  logicNode: 'IF',
  ports: [
    { id: 'cond', role: 'input', label: 'COND' },
    { id: 'then', role: 'input', label: 'THEN' },
    { id: 'else', role: 'input', label: 'ELSE' },
    { id: 'out', role: 'output', label: 'OUT' },
  ],
};

export const componentLibrary: Record<string, ComponentDefinition> = {
  power,
  battery: power,
  ground,
  relay,
  relay4: relay,
  relay5: relay,
  fuse,
  lamp,
  switch: switchNode,
  splitter,
  AND: andNode,
  OR: orNode,
  NOT: notNode,
  IF: ifNode,
};

const createSplitterDefinition = (portCount: number): ComponentDefinition => {
  const outputCount = Math.max(2, portCount - 1);
  const outputPorts: ComponentPort[] = Array.from({ length: outputCount }, (_, index) => ({
    id: `out${index + 1}`,
    role: 'output',
    label: `OUT ${index + 1}`,
  }));
  return {
    kind: 'splitter',
    behavior: 'splitter',
    ports: [
      { id: 'in', role: 'input', label: 'IN' },
      ...outputPorts,
    ],
  };
};

export const getComponentDefinition = (kind: string, portCount: number): ComponentDefinition =>
  kind === 'splitter'
    ? createSplitterDefinition(portCount)
    : componentLibrary[kind] ?? {
        kind,
        behavior: 'passthrough',
        ports: Array.from({ length: portCount }, (_, index) => ({ id: `p${index + 1}`, role: 'bidirectional', label: `P${index + 1}` })),
      };
