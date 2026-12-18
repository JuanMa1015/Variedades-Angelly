import { act, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { iniciarReintento } from '../../api/conexionEstado';
import AvisoConexion from '../AvisoConexion';

describe('AvisoConexion', () => {
  it('no muestra nada mientras la conexion va bien', () => {
    render(<AvisoConexion />);

    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('avisa que el servidor esta tardando mientras se reintenta y se quita al recuperarse', () => {
    render(<AvisoConexion />);

    let liberar;
    act(() => { liberar = iniciarReintento(); });
    expect(screen.getByRole('status')).toHaveTextContent(/tardando en responder/i);

    act(() => liberar());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('con varias lecturas reintentando el aviso sigue hasta que termina la ultima', () => {
    render(<AvisoConexion />);

    let a;
    let b;
    act(() => { a = iniciarReintento(); b = iniciarReintento(); });

    act(() => a());
    expect(screen.getByRole('status')).toBeInTheDocument(); // la otra lectura aun reintenta

    act(() => b());
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('liberar dos veces la misma lectura no apaga el aviso de otra', () => {
    render(<AvisoConexion />);

    let a;
    let b;
    act(() => { a = iniciarReintento(); b = iniciarReintento(); });
    act(() => { a(); a(); });

    expect(screen.getByRole('status')).toBeInTheDocument();
    act(() => b());
  });
});
