import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import EscanerCelularModal from '../EscanerCelularModal';

describe('EscanerCelularModal', () => {
  it('muestra el enlace de la pagina del celular y permite copiarlo', async () => {
    const escribir = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: escribir } });

    render(<EscanerCelularModal abierto onClose={() => {}} />);

    expect(screen.getByText(`${window.location.origin}/escaner`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Copiar/ }));

    await waitFor(() => expect(escribir).toHaveBeenCalledWith(`${window.location.origin}/escaner`));
    expect(await screen.findByText('Copiado')).toBeInTheDocument();
  });

  it('cerrado no pinta nada', () => {
    render(<EscanerCelularModal abierto={false} onClose={() => {}} />);

    expect(screen.queryByText('Usar el celular como lector')).not.toBeInTheDocument();
  });
});
