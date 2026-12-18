import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({ leerCodigos: vi.fn() }));
vi.mock('../../../api/escanerApi', () => apiMocks);

import { useEscanerRemoto } from '../useEscanerRemoto';

const Prueba = ({ onScan, enabled = true }) => {
  useEscanerRemoto({ enabled, onScan, intervaloMs: 1000 });
  return null;
};

describe('useEscanerRemoto', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiMocks.leerCodigos.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('la primera consulta solo fija el punto de partida y despues entrega lo nuevo una sola vez', async () => {
    const onScan = vi.fn();
    apiMocks.leerCodigos
      .mockResolvedValueOnce({ ultimo_id: 7, codigos: [] })
      .mockResolvedValueOnce({ ultimo_id: 8, codigos: [{ id: 8, codigo: '7702189060204' }] })
      .mockResolvedValue({ ultimo_id: 8, codigos: [] });
    render(<Prueba onScan={onScan} />);

    await vi.advanceTimersByTimeAsync(0);
    expect(apiMocks.leerCodigos).toHaveBeenNthCalledWith(1, null);
    expect(onScan).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(apiMocks.leerCodigos).toHaveBeenNthCalledWith(2, 7);
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith('7702189060204');

    await vi.advanceTimersByTimeAsync(1000);
    expect(apiMocks.leerCodigos).toHaveBeenNthCalledWith(3, 8);
    expect(onScan).toHaveBeenCalledTimes(1);
  });

  it('si una consulta falla sigue intentando en el siguiente ciclo', async () => {
    const onScan = vi.fn();
    apiMocks.leerCodigos
      .mockResolvedValueOnce({ ultimo_id: 1, codigos: [] })
      .mockRejectedValueOnce(new Error('Sin red'))
      .mockResolvedValue({ ultimo_id: 2, codigos: [{ id: 2, codigo: '7701000000011' }] });
    render(<Prueba onScan={onScan} />);

    await vi.advanceTimersByTimeAsync(1000); // 2.a consulta: falla
    expect(onScan).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000); // 3.a consulta: entrega, y el id de partida no se perdio
    expect(apiMocks.leerCodigos).toHaveBeenNthCalledWith(3, 1);
    expect(onScan).toHaveBeenCalledWith('7701000000011');
  });

  it('desactivado no consulta nada y al desmontar deja de consultar', async () => {
    apiMocks.leerCodigos.mockResolvedValue({ ultimo_id: 1, codigos: [] });
    const apagado = render(<Prueba onScan={vi.fn()} enabled={false} />);
    await vi.advanceTimersByTimeAsync(3000);
    expect(apiMocks.leerCodigos).not.toHaveBeenCalled();
    apagado.unmount();

    const { unmount } = render(<Prueba onScan={vi.fn()} />);
    await vi.advanceTimersByTimeAsync(1000);
    const llamadas = apiMocks.leerCodigos.mock.calls.length;
    unmount();
    await vi.advanceTimersByTimeAsync(5000);

    expect(apiMocks.leerCodigos).toHaveBeenCalledTimes(llamadas);
  });
});
