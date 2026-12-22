import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({ leerCodigos: vi.fn() }));
vi.mock('../../../api/escanerApi', () => apiMocks);

import { useEscanerRemoto } from '../useEscanerRemoto';

const Prueba = ({ onScan, enabled = true }) => {
  useEscanerRemoto({ enabled, onScan, intervaloMs: 1000, intervaloOciosoMs: 5000 });
  return null;
};

const respuesta = (ultimoId, codigos = [], celularActivo = true) => ({ ultimo_id: ultimoId, codigos, celular_activo: celularActivo });

describe('useEscanerRemoto', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    apiMocks.leerCodigos.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('la primera consulta solo fija el punto de partida y despues entrega lo nuevo una sola vez', async () => {
    const onScan = vi.fn();
    apiMocks.leerCodigos
      .mockResolvedValueOnce(respuesta(7))
      .mockResolvedValueOnce(respuesta(8, [{ id: 8, codigo: '7702189060204' }]))
      .mockResolvedValue(respuesta(8));
    render(<Prueba onScan={onScan} />);

    await vi.advanceTimersByTimeAsync(0);
    expect(apiMocks.leerCodigos).toHaveBeenNthCalledWith(1, null);
    expect(onScan).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(apiMocks.leerCodigos).toHaveBeenNthCalledWith(2, 7);
    expect(onScan).toHaveBeenCalledTimes(1);
    expect(onScan).toHaveBeenCalledWith('7702189060204', 1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(apiMocks.leerCodigos).toHaveBeenNthCalledWith(3, 8);
    expect(onScan).toHaveBeenCalledTimes(1);
  });

  it('entrega la cantidad con su signo cuando el celular suma o resta', async () => {
    const onScan = vi.fn();
    apiMocks.leerCodigos
      .mockResolvedValueOnce(respuesta(7))
      .mockResolvedValueOnce(respuesta(9, [{ id: 8, codigo: '7702189060204', cantidad: 1 }, { id: 9, codigo: '7702189060204', cantidad: -1 }]))
      .mockResolvedValue(respuesta(9));
    render(<Prueba onScan={onScan} />);

    await vi.advanceTimersByTimeAsync(1000);

    expect(onScan.mock.calls).toEqual([['7702189060204', 1], ['7702189060204', -1]]);
  });

  it('con el celular sin usar consulta cada 5 s, y pasa a cada segundo en cuanto el celular se activa', async () => {
    apiMocks.leerCodigos
      .mockResolvedValueOnce(respuesta(1, [], false))
      .mockResolvedValueOnce(respuesta(1, [], false))
      .mockResolvedValueOnce(respuesta(1, [], true)) // el celular se abrio
      .mockResolvedValue(respuesta(1, [], true));
    render(<Prueba onScan={vi.fn()} />);

    await vi.advanceTimersByTimeAsync(0);
    expect(apiMocks.leerCodigos).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(4999); // aun no toca
    expect(apiMocks.leerCodigos).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(apiMocks.leerCodigos).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(5000);
    expect(apiMocks.leerCodigos).toHaveBeenCalledTimes(3); // esta respuesta trae celular_activo = true

    await vi.advanceTimersByTimeAsync(3000); // ahora cada segundo
    expect(apiMocks.leerCodigos).toHaveBeenCalledTimes(6);
  });

  it('si una consulta falla sigue intentando en el siguiente ciclo', async () => {
    const onScan = vi.fn();
    apiMocks.leerCodigos
      .mockResolvedValueOnce(respuesta(1))
      .mockRejectedValueOnce(new Error('Sin red'))
      .mockResolvedValue(respuesta(2, [{ id: 2, codigo: '7701000000011' }]));
    render(<Prueba onScan={onScan} />);

    await vi.advanceTimersByTimeAsync(1000); // 2.a consulta: falla
    expect(onScan).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000); // 3.a consulta: entrega, y el id de partida no se perdio
    expect(apiMocks.leerCodigos).toHaveBeenNthCalledWith(3, 1);
    expect(onScan).toHaveBeenCalledWith('7701000000011', 1);
  });

  it('desactivado no consulta nada y al desmontar deja de consultar', async () => {
    apiMocks.leerCodigos.mockResolvedValue(respuesta(1));
    const apagado = render(<Prueba onScan={vi.fn()} enabled={false} />);
    await vi.advanceTimersByTimeAsync(3000);
    expect(apiMocks.leerCodigos).not.toHaveBeenCalled();
    apagado.unmount();

    const { unmount } = render(<Prueba onScan={vi.fn()} />);
    await vi.advanceTimersByTimeAsync(1000);
    const llamadas = apiMocks.leerCodigos.mock.calls.length;
    unmount();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(apiMocks.leerCodigos).toHaveBeenCalledTimes(llamadas);
  });
});
