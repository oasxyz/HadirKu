// Pembungkus font Inter mengganti `TextInput` milik react-native. Properti statisnya
// (`TextInput.State`) harus ikut, karena Screen memakainya untuk menggeser isian di atas keyboard.
import * as RN from 'react-native';

import { pasangFontInter } from '@/constants/font-inter';

describe('pasangFontInter', () => {
  it('tetap menyediakan TextInput.State setelah TextInput dibungkus', () => {
    const asli = RN.TextInput;
    pasangFontInter();
    const terpasang = (require('react-native') as typeof RN).TextInput;

    expect(terpasang).not.toBe(asli);
    expect(typeof terpasang.State.currentlyFocusedInput).toBe('function');
  });
});
