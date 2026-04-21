import { useEffect, useRef, type ReactElement } from 'react';
import styled from 'styled-components';
import { CanvasEngine } from '../engine/canvasEngine';

const CanvasRoot = styled.canvas`
  width: 100%;
  height: 100%;
  display: block;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  background: #0f1115;
`;

interface CanvasViewProps {
  onReady: (engine: CanvasEngine) => void;
}

export const CanvasView = ({ onReady }: CanvasViewProps): ReactElement => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current) {
      return;
    }

    const engine = new CanvasEngine({ canvas: canvasRef.current });
    engine.start();
    onReady(engine);

    return () => engine.destroy();
  }, [onReady]);

  return <CanvasRoot ref={canvasRef} />;
};
