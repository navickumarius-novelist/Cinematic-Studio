const KINDS = {
  // An iPhone gives its own kind of pictures as JPG when only these are asked for.
  picture: 'image/jpeg,image/png,image/webp',
  // Some devices do not know that these are sounds, so they are named as well.
  sound: 'audio/*,.mp3,.wav,.m4a,.ogg',
};

/** Opens the window of the device for choosing files. */
export function chooseFiles(onFiles: (files: File[]) => void, several = false, kind: keyof typeof KINDS = 'picture') {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = KINDS[kind];
  input.multiple = several;
  input.onchange = () => {
    const files = [...(input.files ?? [])];
    if (files.length > 0) onFiles(files);
  };
  input.click();
}
