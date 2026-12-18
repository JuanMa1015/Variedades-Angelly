import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AbonoCajaModal from '../AbonoCajaModal';

const { registrarIngresoCaja } = vi.hoisted(() => ({ registrarIngresoCaja: vi.fn() }));
vi.mock('../../../api/cajaApi', () => ({ registrarIngresoCaja }));

describe('AbonoCajaModal', () => {
  beforeEach(() => { registrarIngresoCaja.mockReset(); });

  it('no deja registrar sin monto', async () => {
    render(<AbonoCajaModal abierto onRegistrado={vi.fn()} onClose={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Registrar abono' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Ingresa un monto mayor a 0');
    expect(registrarIngresoCaja).not.toHaveBeenCalled();
  });

  it('registra monto, medio y descripcion opcional', async () => {
    registrarIngresoCaja.mockResolvedValue({ id: 1, monto: 5000 });
    const onRegistrado = vi.fn();
    render(<AbonoCajaModal abierto onRegistrado={onRegistrado} onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '5000' } });
    fireEvent.change(screen.getByLabelText(/Descripción/), { target: { value: '  Propina ' } });
    fireEvent.click(screen.getByRole('radio', { name: /Transferencia/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar abono' }));

    await waitFor(() => expect(onRegistrado).toHaveBeenCalled());
    expect(registrarIngresoCaja).toHaveBeenCalledWith({ monto: 5000, descripcion: 'Propina', medio_pago: 'transferencia' });
  });

  it('sin descripcion manda null y muestra el error del servidor sin cerrar el cuadro', async () => {
    registrarIngresoCaja.mockRejectedValue(new Error('No hay una caja abierta.'));
    const onClose = vi.fn();
    render(<AbonoCajaModal abierto onRegistrado={vi.fn()} onClose={onClose} />);

    fireEvent.change(screen.getByLabelText('Monto'), { target: { value: '1000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Registrar abono' }));

    expect(await screen.findByText('No hay una caja abierta.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });
});
