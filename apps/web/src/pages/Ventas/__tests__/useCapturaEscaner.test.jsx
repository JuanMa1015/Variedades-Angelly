import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCapturaEscaner } from '../useCapturaEscaner';

const Prueba = ({ onScan, enabled = true }) => {
  useCapturaEscaner({ enabled, onScan });
  return (
    <div>
      <button type="button">Tarjeta</button>
      <input aria-label="Campo" />
      <div role="dialog"><button type="button">Dentro</button></div>
    </div>
  );
};

// Teclea una cadena con `gap` ms entre teclas y termina con Enter, como haria un lector.
const teclear = (destino, texto, gap, enter = true) => {
  [...texto].forEach((tecla) => {
    fireEvent.keyDown(destino, { key: tecla });
    vi.advanceTimersByTime(gap);
  });
  if (enter) return fireEvent.keyDown(destino, { key: 'Enter' });
  return true;
};

describe('useCapturaEscaner', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('captura una rafaga rapida con Enter aunque el foco este en un boton y no deja pulsarlo', () => {
    const onScan = vi.fn();
    const { getByText } = render(<Prueba onScan={onScan} />);
    const boton = getByText('Tarjeta');
    boton.focus();

    const noCancelado = teclear(boton, '7702189060204', 10);

    expect(onScan).toHaveBeenCalledWith('7702189060204');
    expect(noCancelado).toBe(false);
  });

  it('no captura lo que una persona teclea despacio', () => {
    const onScan = vi.fn();
    render(<Prueba onScan={onScan} />);

    teclear(document.body, '7702189060204', 300);

    expect(onScan).not.toHaveBeenCalled();
  });

  it('ignora codigos demasiado cortos y el Enter solo', () => {
    const onScan = vi.fn();
    render(<Prueba onScan={onScan} />);

    teclear(document.body, '123', 10);
    fireEvent.keyDown(document.body, { key: 'Enter' });

    expect(onScan).not.toHaveBeenCalled();
  });

  it('no interfiere cuando se escribe en un campo ni dentro de un cuadro de dialogo', () => {
    const onScan = vi.fn();
    const { getByLabelText, getByText } = render(<Prueba onScan={onScan} />);

    teclear(getByLabelText('Campo'), '7702189060204', 10);
    teclear(getByText('Dentro'), '7702189060204', 10);

    expect(onScan).not.toHaveBeenCalled();
  });

  it('no hace nada si esta desactivado (caja cerrada, comprobante en pantalla)', () => {
    const onScan = vi.fn();
    render(<Prueba onScan={onScan} enabled={false} />);

    teclear(document.body, '7702189060204', 10);

    expect(onScan).not.toHaveBeenCalled();
  });

  it('dos escaneos seguidos se capturan por separado', () => {
    const onScan = vi.fn();
    render(<Prueba onScan={onScan} />);

    teclear(document.body, '7702189060204', 10);
    vi.advanceTimersByTime(500);
    teclear(document.body, '7701000000011', 10);

    expect(onScan).toHaveBeenNthCalledWith(1, '7702189060204');
    expect(onScan).toHaveBeenNthCalledWith(2, '7701000000011');
  });
});
