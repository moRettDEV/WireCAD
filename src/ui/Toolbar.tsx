import { type ReactElement } from 'react';
import styled from 'styled-components';
import { useAppStore } from '../state/appStore';
import { Icon } from './Icon';
import cursorIcon from './icons/20px/outline/other/cursor-20.svg';
import wireIcon from './icons/20px/outline/facilities/curve.svg';
import frameIcon from './icons/20px/outline/other/frame-20.svg';
import refreshIcon from './icons/20px/outline/arrow/refresh.svg';
import playIcon from './icons/20px/outline/player/play.svg';
import stopIcon from './icons/20px/outline/player/stop.svg';

interface ToolButtonProps {
  $active?: boolean;
}

const ToolbarRoot = styled.footer`
  position: fixed;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  z-index: 40;
  display: flex;
  justify-content: center;
  align-items: center;
  min-width: min(760px, calc(100vw - 48px));
  padding: 0;
  pointer-events: none;
`;

const Dock = styled.div`
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 18px;
  background: rgba(18, 21, 27, 0.92);
  border: 1px solid rgba(255, 255, 255, 0.09);
  box-shadow: 0 18px 42px rgba(0, 0, 0, 0.38);
  backdrop-filter: blur(18px);
`;

const ToolButton = styled.button<ToolButtonProps>`
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 42px;
  min-height: 42px;
  padding: 0;
  border-radius: 12px;
  border: 1px solid ${({ $active }) => ($active ? 'rgba(91, 140, 255, 0.7)' : 'rgba(255, 255, 255, 0.08)')};
  background: ${({ $active }) => ($active ? 'rgba(91, 140, 255, 0.22)' : 'rgba(255, 255, 255, 0.03)')};
  color: ${({ $active }) => ($active ? '#ffffff' : '#e8ecf3')};
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.03);
`;

const IconButtonContent = styled.span`
  display: inline-flex;
  align-items: center;
  justify-content: center;
`;

const ShortcutChip = styled.div`
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: rgba(255, 255, 255, 0.04);
  color: #c5cfde;
`;

export const Toolbar = (): ReactElement => {
  const tool = useAppStore((state) => state.tool);
  const setTool = useAppStore((state) => state.setTool);
  const zoom = useAppStore((state) => state.canvas.zoom);
  const toggleSimulation = useAppStore((state) => state.toggleSimulation);
  const simulation = useAppStore((state) => state.simulation);
  const routeAllWires = useAppStore((state) => state.routeAllWires);
  const compactSchema = useAppStore((state) => state.compactSchema);

  return (
    <ToolbarRoot>
      <Dock>
        <ToolButton type="button" title="Перемещение" aria-label="Инструмент перемещения" $active={tool === 'select'} onClick={() => setTool('select')}>
          <IconButtonContent>
            <Icon src={cursorIcon} label="Инструмент перемещения" />
          </IconButtonContent>
        </ToolButton>
        <ToolButton type="button" title="Провод" aria-label="Инструмент провода" $active={tool === 'wire'} onClick={() => setTool('wire')}>
          <IconButtonContent>
            <Icon src={wireIcon} label="Инструмент провода" />
          </IconButtonContent>
        </ToolButton>
        <ToolButton type="button" title="Секция" aria-label="Инструмент секции" $active={tool === 'section'} onClick={() => setTool('section')}>
          <IconButtonContent>
            <Icon src={frameIcon} label="Инструмент секции" />
          </IconButtonContent>
        </ToolButton>
        <ToolButton type="button" title="Проложить провода" aria-label="Проложить провода" onClick={routeAllWires}>
          <IconButtonContent>
            <Icon src={refreshIcon} label="Проложить провода" />
          </IconButtonContent>
        </ToolButton>
        <ToolButton type="button" title="Уплотнить схему" aria-label="Уплотнить схему" onClick={compactSchema}>
          <IconButtonContent>
            <Icon src={refreshIcon} label="Уплотнить схему" />
          </IconButtonContent>
        </ToolButton>
        <ToolButton
          type="button"
          title={simulation ? 'Пробел · Остановить симуляцию' : 'Пробел · Запустить симуляцию'}
          aria-label={simulation ? 'Остановить симуляцию' : 'Запустить симуляцию'}
          $active={Boolean(simulation)}
          onClick={toggleSimulation}
        >
          <IconButtonContent>
            <Icon src={simulation ? stopIcon : playIcon} label={simulation ? 'Остановить симуляцию' : 'Запустить симуляцию'} />
          </IconButtonContent>
        </ToolButton>
        <ShortcutChip>{Math.round(zoom * 100)}%</ShortcutChip>
      </Dock>
    </ToolbarRoot>
  );
};
