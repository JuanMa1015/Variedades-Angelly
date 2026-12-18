import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({ publicarCodigo: vi.fn(), fetchEstadoEscaner: vi.fn() }));
vi.mock('../../api/escanerApi', () => apiMocks);
vi.mock('../Ventas/scanSound', () => ({ pitar: vi.fn() }));

import EscanerCelular from '../EscanerCelular';

const pista = { stop: vi.fn() };

const simularCamara = (lecturas) => {
  const detect = vi.fn(async () => lecturas);
  class FakeDetector {
    static getSupportedFormats = async () => ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];

    detect = detect;
  }
  window.BarcodeDetector = FakeDetector;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [pista] }) },
  });
  HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(HTMLMediaElement.prototype, 'readyState', { configurable: true, get: () => 4 });
  return detect;
};

describe('EscanerCelular', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.publicarCodigo.mockResolvedValue({ id: 1, pos_conectado: true });
    apiMocks.fetchEstadoEscaner.mockResolvedValue({ pos_conectado: true });
  });
  afterEach(() => {
    delete window.BarcodeDetector;
    delete navigator.mediaDevices;
  });

  it('si el navegador no puede leer codigos con la camara lo explica', () => {
    delete window.BarcodeDetector;

    render(<EscanerCelular />);

    expect(screen.getByText('Este navegador no puede leer códigos con la cámara')).toBeInTheDocument();
    expect(screen.getByText(/Chrome para Android/)).toBeInTheDocument();
  });

  it('lee el codigo, lo manda una sola vez aunque siga frente a la camara y muestra el POS conectado', async () => {
    simularCamara([{ rawValue: '7702189060204' }]);

    render(<EscanerCelular />);

    expect(await screen.findByLabelText('Últimos escaneos')).toBeInTheDocument();
    await waitFor(() => expect(apiMocks.publicarCodigo).toHaveBeenCalledWith('7702189060204'));
    expect(await screen.findByText('POS conectado')).toBeInTheDocument();
    await new Promise((resolver) => { setTimeout(resolver, 450); }); // varios ciclos de lectura con el mismo codigo
    expect(apiMocks.publicarCodigo).toHaveBeenCalledTimes(1);
    expect(screen.getByText('7702189060204')).toBeInTheDocument();
  });

  it('si no se pudo enviar lo muestra en rojo con el motivo', async () => {
    simularCamara([{ rawValue: '7702189060204' }]);
    apiMocks.publicarCodigo.mockRejectedValue(new Error('Sin conexion'));

    render(<EscanerCelular />);

    expect(await screen.findByText('Sin conexion')).toBeInTheDocument();
  });

  it('si se niega el permiso de la camara pide permitirlo', async () => {
    simularCamara([]);
    navigator.mediaDevices.getUserMedia.mockRejectedValue(new Error('NotAllowedError'));

    render(<EscanerCelular />);

    expect(await screen.findByText('No se pudo abrir la cámara')).toBeInTheDocument();
  });

  it('al salir apaga la camara', async () => {
    simularCamara([]);

    const { unmount } = render(<EscanerCelular />);
    await screen.findByLabelText('Últimos escaneos');
    unmount();

    expect(pista.stop).toHaveBeenCalled();
  });
});
