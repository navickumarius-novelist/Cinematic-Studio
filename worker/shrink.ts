/** The part of Cloudflare Images used here. */
export interface Images {
  input(picture: ReadableStream): {
    transform(change: { width: number; fit: 'scale-down' }): {
      output(how: { format: 'image/webp' | 'image/jpeg'; quality: number }): Promise<{ response(): Response }>;
    };
  };
}

/** As wide as the small copies that the browser makes of pictures added in the studio. */
export const SMALL = { width: 640, format: 'image/webp', quality: 80 } as const;
/** Enough to tell what is in a picture, and little for an assistant to read. */
export const GLIMPSE = { width: 512, format: 'image/jpeg', quality: 60 } as const;
/** Enough to find what is wrong in one. */
export const CLOSE_LOOK = { width: 1280, format: 'image/jpeg', quality: 75 } as const;

/**
 * A smaller copy of a picture. Undefined when there is none to be had: a month has 5000 for free, and
 * then it stops instead of costing money. Everything works without one.
 */
export async function shrink(
  images: Images,
  picture: ReadableStream,
  { width, format, quality }: typeof SMALL | typeof GLIMPSE | typeof CLOSE_LOOK,
): Promise<ArrayBuffer | undefined> {
  try {
    const made = await images.input(picture).transform({ width, fit: 'scale-down' }).output({ format, quality });
    const response = made.response();
    return response.ok ? await response.arrayBuffer() : undefined;
  } catch (error) {
    console.error('A picture could not be made smaller', error);
    return undefined;
  }
}
