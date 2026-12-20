import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({ publicarCodigo: vi.fn(), fetchEstadoEscaner: vi.fn() }));
vi.mock('../../api/escanerApi', () => apiMocks);
vi.mock('../Ventas/scanSound', () => ({ pitar: vi.fn() }));

import EscanerCelular from '../EscanerCelular';

const pista = { stop: vi.fn() };
const PRODUCTO = { id: 7, nombre: 'Arroz Diana 500g', precio_venta: 4500, stock_actual: 3, imagen_url: null };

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
    apiMocks.publicarCodigo.mockResolvedValue({ id: 1, pos_conectado: true, producto: PRODUCTO });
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
    await waitFor(() => expect(apiMocks.publicarCodigo).toHaveBeenCalledWith('7702189060204', 1));
    expect(await screen.findByText('POS conectado')).toBeInTheDocument();
    await new Promise((resolver) => { setTimeout(resolver, 450); }); // varios ciclos de lectura con el mismo codigo
    expect(apiMocks.publicarCodigo).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/7702189060204/)).toBeInTheDocument();
  });

  it('muestra la ficha del producto: nombre, precio y stock, con 1 unidad enviada al POS', async () => {
    simularCamara([{ rawValue: '7702189060204' }]);

    render(<EscanerCelular />);

    expect(await screen.findByText('Arroz Diana 500g')).toBeInTheDocument();
    expect(screen.getByText(/4\.500/)).toBeInTheDocument();
    expect(screen.getByText('Stock: 3')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: /Cantidad de Arroz/ })).getByText('1')).toBeInTheDocument();
  });

  it('el boton + suma una unidad y el - la resta, y cada cambio se envia al POS', async () => {
    simularCamara([{ rawValue: '7702189060204' }]);
    render(<EscanerCelular />);
    const grupo = await screen.findByRole('group', { name: /Cantidad de Arroz/ });

    fireEvent.click(screen.getByRole('button', { name: /Agregar una unidad/ }));
    await waitFor(() => expect(within(grupo).getByText('2')).toBeInTheDocument());
    expect(apiMocks.publicarCodigo).toHaveBeenLastCalledWith('7702189060204', 1);

    fireEvent.click(screen.getByRole('button', { name: /Quitar una unidad/ }));
    await waitFor(() => expect(within(grupo).getByText('1')).toBeInTheDocument());
    expect(apiMocks.publicarCodigo).toHaveBeenLastCalledWith('7702189060204', -1);
  });

  it('no deja pasar del stock ni bajar de cero', async () => {
    simularCamara([{ rawValue: '7702189060204' }]);
    render(<EscanerCelular />);
    const grupo = await screen.findByRole('group', { name: /Cantidad de Arroz/ });

    fireEvent.click(screen.getByRole('button', { name: /Agregar una unidad/ }));
    await waitFor(() => expect(within(grupo).getByText('2')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: /Agregar una unidad/ }));
    await waitFor(() => expect(within(grupo).getByText('3')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: /Agregar una unidad/ })).toBeDisabled(); // stock 3

    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: /Quitar una unidad/ }));
      await waitFor(() => expect(within(grupo).getByText(String(2 - i))).toBeInTheDocument());
    }
    expect(screen.getByRole('button', { name: /Quitar una unidad/ })).toBeDisabled();
  });

  it('si el codigo no corresponde a ningun producto lo avisa y no ofrece botones', async () => {
    simularCamara([{ rawValue: '7709999999999' }]);
    apiMocks.publicarCodigo.mockResolvedValue({ id: 2, pos_conectado: true, producto: null });

    render(<EscanerCelular />);

    expect(await screen.findByText('No existe un producto con este código')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /unidad/ })).not.toBeInTheDocument();
  });

  it('si falla un ajuste conserva la cantidad y muestra el motivo', async () => {
    simularCamara([{ rawValue: '7702189060204' }]);
    render(<EscanerCelular />);
    const grupo = await screen.findByRole('group', { name: /Cantidad de Arroz/ });
    apiMocks.publicarCodigo.mockRejectedValueOnce(new Error('Sin conexion'));

    fireEvent.click(screen.getByRole('button', { name: /Agregar una unidad/ }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Sin conexion');
    expect(within(grupo).getByText('1')).toBeInTheDocument();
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
