import { afterEach, describe, expect, it } from 'vitest';
import { bloquearScroll } from '../bloqueoScroll';

describe('bloquearScroll', () => {
  afterEach(() => {
    document.body.style.overflow = '';
  });

  it('bloquea al pedirlo y devuelve la pagina a como estaba al liberar', () => {
    const liberar = bloquearScroll();
    expect(document.body.style.overflow).toBe('hidden');

    liberar();
    expect(document.body.style.overflow).toBe('');
  });

  it('con dos bloqueos anidados la pagina sigue bloqueada hasta liberar ambos, en cualquier orden', () => {
    const a = bloquearScroll();
    const b = bloquearScroll();

    a();
    expect(document.body.style.overflow).toBe('hidden');
    b();
    expect(document.body.style.overflow).toBe('');
  });

  it('cerrar en el orden contrario no deja la pagina bloqueada (el error que congelaba el inventario)', () => {
    const a = bloquearScroll();
    const b = bloquearScroll();

    b();
    a();

    expect(document.body.style.overflow).toBe('');
  });

  it('liberar dos veces el mismo bloqueo no desbloquea los demas', () => {
    const a = bloquearScroll();
    const b = bloquearScroll();

    a();
    a();
    expect(document.body.style.overflow).toBe('hidden');
    b();
    expect(document.body.style.overflow).toBe('');
  });

  it('respeta un overflow que la pagina ya tuviera', () => {
    document.body.style.overflow = 'scroll';

    const liberar = bloquearScroll();
    liberar();

    expect(document.body.style.overflow).toBe('scroll');
  });
});
