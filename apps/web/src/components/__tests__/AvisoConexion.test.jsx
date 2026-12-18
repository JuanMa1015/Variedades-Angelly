import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { marcarReintentando } from '../../api/conexionEstado';
import AvisoConexion from '../AvisoConexion';

describe('AvisoConexion', () => {
  afterEach(() => {
    act(() => marcarReintentando(false));
  });

  it('no muestra nada mientras la conexion va bien', () => {
    render(<AvisoConexion />);

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('avisa que el servidor esta tardando mientras se reintenta y se quita al recuperarse', () => {
    render(<AvisoConexion />);

    act(() => marcarReintentando(true));
    expect(screen.getByRole('status')).toHaveTextContent(/tardando en responder/i);

    act(() => marcarReintentando(false));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
