import styled from 'styled-components';

export const StageWrapper = styled.div`
  flex: 1;
  display: flex;
  align-items: stretch;
  justify-content: center;
  width: 100%;
  height: 100%;
  overflow: hidden;
  padding: 0;
`;

export const Stage = styled.div`
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: 0;
  border: 0;
  background: repeating-linear-gradient(
    0deg,
    rgba(255,255,255,0.02) 0px,
    rgba(255,255,255,0.02) 1px,
    transparent 1px,
    transparent 16px
  ), repeating-linear-gradient(
    90deg,
    rgba(255,255,255,0.02) 0px,
    rgba(255,255,255,0.02) 1px,
    transparent 1px,
    transparent 16px
  ), radial-gradient(1200px 600px at 50% 45%, rgba(91, 140, 255, 0.12), transparent 58%), linear-gradient(180deg,#14171d,#0f1216);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.02);
`;

export const BoardLayer = styled.div`
  position: absolute;
  inset: 0;
  transform-origin: 0 0;
`;

export const ComponentShell = styled.div<{ $width: number; $height: number }>`
  position: absolute;
  width: ${({ $width }) => $width}px;
  height: ${({ $height }) => $height}px;
  background: #171a21;
  border: 1.5px solid #32394b;
  border-radius: 12px;
  box-shadow: 0 4px 24px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(255, 255, 255, 0.03);
  overflow: visible;
`;

export const ShellHeader = styled.div<{ $color: string }>`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 36px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
  border-radius: 10px 10px 0 0;
  padding: 0 14px;
  display: flex;
  align-items: center;
  background: linear-gradient(90deg, ${({ $color }) => $color}22 0%, transparent 100%);
  pointer-events: none;
`;

export const ShellTitle = styled.span`
  font-size: 13px;
  font-weight: 600;
  color: #e8ecf3;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
`;

export const ShellColorDot = styled.span<{ $color: string }>`
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: ${({ $color }) => $color};
  margin-right: 8px;
  flex-shrink: 0;
`;
