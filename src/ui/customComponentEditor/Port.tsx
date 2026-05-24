import React from 'react';
import styled from 'styled-components';
import type { ReactElement } from 'react';

const PortRoot = styled.div<{ x: number; y: number; $role: 'input' | 'output' | 'bidirectional'; $active: boolean }>`
  position: absolute;
  left: ${({ x }) => x}px;
  top: ${({ y }) => y}px;
  width: 28px;
  height: 28px;
  display: flex;
  align-items: center;
  justify-content: ${({ $role }) => ($role === 'output' ? 'flex-start' : 'flex-end')};
  cursor: grab;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  pointer-events: auto;

  &::before {
    content: '';
    position: absolute;
    ${({ $role }) => ($role === 'output' ? 'left: 12px;' : 'right: 12px;')}
    top: 13px;
    width: 12px;
    height: 2px;
    background: rgba(152, 167, 194, 0.65);
    border-radius: 2px;
  }

  &:active {
    cursor: grabbing;
  }
`;

const Dot = styled.span`
  width: 10px;
  height: 10px;
  border-radius: 999px;
  background: #5b8cff;
  border: 1px solid rgba(255, 255, 255, 0.52);
  box-shadow: 0 0 0 2px rgba(91, 140, 255, 0.2);
  z-index: 1;
`;

const Label = styled.span<{ $role: 'input' | 'output' | 'bidirectional' }>`
  position: absolute;
  top: 4px;
  ${({ $role }) => ($role === 'output' ? 'left: 32px;' : 'right: 32px;')}
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  color: #dbe4ff;
  white-space: nowrap;
  pointer-events: none;
`;

interface Props {
  id: string;
  x: number;
  y: number;
  label?: string;
  role?: 'input' | 'output' | 'bidirectional';
  active?: boolean;
  onPointerDown: (ev: React.PointerEvent, id: string) => void;
}

const Port = ({ id, x, y, label, role = 'bidirectional', active = false, onPointerDown }: Props): ReactElement => (
  <PortRoot data-pin="true" x={x} y={y} $role={role} $active={active} onPointerDown={(e) => onPointerDown(e, id)}>
    <Dot />
    <Label $role={role}>{label ?? 'p'}</Label>
  </PortRoot>
);

export default Port;
