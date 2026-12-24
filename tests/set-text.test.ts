// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { setText } from '../src/client/match/setText';

describe('a rolling number', () => {
  it('changes its text without a new node, and still works on an empty or mixed element', () => {
    const el = document.createElement('span');
    setText(el, '1');
    const node = el.firstChild;
    setText(el, '22');
    expect(el.textContent).toBe('22');
    expect(el.firstChild).toBe(node);
    el.append(document.createElement('b'));
    setText(el, '333');
    expect(el.innerHTML).toBe('333');
  });
});
