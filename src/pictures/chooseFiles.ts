/** Opens the window of the device for choosing pictures. */
export function chooseFiles(onFiles: (files: File[]) => void, several = false) {
  const input = document.createElement('input');
  input.type = 'file';
  // An iPhone gives its own kind of pictures as JPG when only these are asked for.
  input.accept = 'image/jpeg,image/png,image/webp';
  input.multiple = several;
  input.onchange = () => {
    const files = [...(input.files ?? [])];
    if (files.length > 0) onFiles(files);
  };
  input.click();
}
