import styled from 'styled-components';
import type { ChangeEvent } from 'react';
import React from 'react';

export const EditorShell = styled.div`
  position: relative;
  width: 100%;
  height: 100%;
  display: grid;
  grid-template-rows: 1fr;
  background: radial-gradient(1000px 560px at 50% 44%, rgba(91, 140, 255, 0.11), transparent 62%), linear-gradient(180deg,#111217,#0f1317);
  color: #e8ecf3;
`;

export const Header = styled.div`
  display:flex; align-items:center; gap:12px; padding:8px 12px; border-bottom:1px solid rgba(255,255,255,0.04);
`;

export const Footer = styled.div`
  display:flex; align-items:center; justify-content:flex-end; gap:8px; padding:8px 12px; border-top:1px solid rgba(255,255,255,0.04);
`;

export const Control = styled.input`
  background: transparent; border: 1px solid rgba(255,255,255,0.06); color: #e8ecf3; padding:6px 8px; border-radius:6px;
`;

export function NumberControl(props: { value: number; onChange: (n: number) => void }) {
  return (
    <Control value={String(props.value)} onChange={(e: ChangeEvent<HTMLInputElement>) => props.onChange(Number(e.target.value) || props.value)} />
  );
}

export default null;
