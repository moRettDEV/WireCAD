import { type ReactElement } from 'react';
import styled from 'styled-components';

interface IconProps {
  src: string;
  label: string;
  size?: number;
}

const IconImage = styled.img<{ $size: number }>`
  width: ${({ $size }) => $size}px;
  height: ${({ $size }) => $size}px;
  display: block;
  filter: brightness(0) invert(1);
  user-select: none;
  -webkit-user-select: none;
`;

export const Icon = ({ src, label, size = 18 }: IconProps): ReactElement => (
  <IconImage src={src} alt={label} aria-hidden="true" $size={size} />
);
