import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import MamitaModal from '../MamitaModal';
import { describirMamita, totalMamita } from '../mamita';

const { crearGasto } = vi.hoisted(() => ({ crearGasto: vi.fn() }));
vi.mock('../../../api/gastosApi', () => ({ crearGasto }));

describe('mamita (cuentas)', () => {
  it('suma precios fijos y arma la descripcion solo con lo elegido', () => {
    const cantidades = { 'coca-1-5': 2, 'huevo-unidad': 3, 'coca-personal': 0 };
    expect(totalMamita(cantidades)).toBe(2 * 6500 + 3 * 600);
    expect(describirMamita(cantidades)).toBe('2 x Coca-Cola 1.5L, 3 x Huevos Unidad');
    expect(totalMamita({})).toBe(0);
  });
});

describe('MamitaModal', () => {
  beforeEach(() => { crearGasto.mockReset(); });

  it('no deja cobrar mientras no hay nada elegido', () => {
    render(<MamitaModal abierto onRegistrado={vi.fn()} onClose={vi.fn()} />);

    expect(screen.getByRole('button', { name: /^Cobrar/ })).toBeDisabled();
  });

  it('suma y resta unidades y el total sigue las cantidades', () => {
    render(<MamitaModal abierto onRegistrado={vi.fn()} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Agregar Canasta huevos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Huevos Unidad' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Huevos Unidad' }));
    expect(screen.getByRole('button', { name: /^Cobrar/ })).toHaveTextContent(/17\.200/);

    fireEvent.click(screen.getByRole('button', { name: 'Quitar Huevos Unidad' }));
    expect(screen.getByRole('button', { name: /^Cobrar/ })).toHaveTextContent(/16\.600/);
    expect(screen.getByRole('button', { name: 'Quitar Coca-Cola Personal' })).toBeDisabled();
  });

  it('al cobrar registra un gasto en efectivo de categoria Mamita', async () => {
    crearGasto.mockResolvedValue({ id: 1 });
    const onRegistrado = vi.fn();
    render(<MamitaModal abierto onRegistrado={onRegistrado} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Agregar Coca-Cola 1.5L' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar Coca-Cola 1.5L' }));
    fireEvent.click(screen.getByRole('button', { name: /^Cobrar/ }));

    await waitFor(() => expect(onRegistrado).toHaveBeenCalledWith({ total: 13000, unidades: 2 }));
    expect(crearGasto).toHaveBeenCalledWith({ categoria: 'Mamita', descripcion: '2 x Coca-Cola 1.5L', monto: 13000 });
  });
});
