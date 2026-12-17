import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AbonosVentaModal from '../AbonosVentaModal';

const clientes = [
  { id: 1, nombre: 'Marta Pérez', deuda_total: 12000 },
  { id: 2, nombre: 'Luis Gómez', deuda_total: 0 },
  { id: 3, nombre: 'Ana Ruiz', deuda_total: 30000 },
];

describe('AbonosVentaModal', () => {
  it('lista solo a quienes deben, del que más debe al que menos', () => {
    render(<AbonosVentaModal abierto clientes={clientes} onRegistrado={vi.fn()} onClose={vi.fn()} />);

    const filas = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(filas).toHaveLength(2);
    expect(filas[0]).toContain('Ana Ruiz');
    expect(filas[1]).toContain('Marta Pérez');
    expect(screen.queryByText('Luis Gómez')).toBeNull();
  });

  it('filtra por nombre y avisa cuando nadie coincide', () => {
    render(<AbonosVentaModal abierto clientes={clientes} onRegistrado={vi.fn()} onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Buscar cliente con deuda'), { target: { value: 'marta' } });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);

    fireEvent.change(screen.getByLabelText('Buscar cliente con deuda'), { target: { value: 'zzz' } });
    expect(screen.getByText(/Ningún cliente con deuda coincide/)).toBeInTheDocument();
  });

  it('al elegir un cliente abre el cuadro de abono con su deuda', () => {
    render(<AbonosVentaModal abierto clientes={clientes} onRegistrado={vi.fn()} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Abonar a Marta Pérez' }));

    expect(screen.getByText('Registrar abono')).toBeInTheDocument();
    expect(screen.getByText('Marta Pérez')).toBeInTheDocument();
  });
});
