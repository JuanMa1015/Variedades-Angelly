import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Margen } from '../EditarProductoModal';
import { precioSugerido } from '../margenHelpers';

describe('precioSugerido (margen meta 30%)', () => {
  it('deja 30% de margen sobre la venta y redondea hacia arriba a los $50', () => {
    expect(precioSugerido(3500)).toBe(5000);
    expect(precioSugerido(1000)).toBe(1450);
    expect(precioSugerido(600)).toBe(900);
    expect(precioSugerido(0)).toBe(0);
  });
});

describe('Margen', () => {
  it('sin costo pide el costo en vez de mostrar 100%', () => {
    render(<Margen costo={0} venta={5000} />);

    expect(screen.getByText('Escribe el costo para ver la ganancia.')).toBeInTheDocument();
    expect(screen.queryByText(/100%/)).toBeNull();
  });

  it('con costo muestra el margen y la meta; si queda corto dice a cuánto vender', () => {
    const { rerender } = render(<Margen costo={3500} venta={5000} />);
    expect(screen.getByText(/Margen: 30% \(meta 30%\)/)).toBeInTheDocument();
    expect(screen.queryByText(/Para 30% vende/)).toBeNull();

    rerender(<Margen costo={3500} venta={4000} />);
    expect(screen.getByText(/Margen: 13%/)).toBeInTheDocument();
    expect(screen.getByText(/Para 30% vende a \$ 5\.000/)).toBeInTheDocument();
  });

  it('por debajo del costo avisa la pérdida', () => {
    render(<Margen costo={3500} venta={3000} />);

    expect(screen.getByRole('alert')).toHaveTextContent('pierdes');
  });
});
