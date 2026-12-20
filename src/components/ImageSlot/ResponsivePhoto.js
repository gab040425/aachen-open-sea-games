import { useState } from 'react';

// For existing frames that need a bare img rather than ImageSlot's wrapper.
// Lazy images can use their actual layout width in browsers supporting sizes="auto".
export default function ResponsivePhoto({ src, variants, sizes, loading = 'lazy', onError, ...props }) {
  const [failedSource, setFailedSource] = useState(null);
  const useVariants = variants && failedSource !== src;
  const responsive = useVariants ? {
    srcSet: sizes ? variants.widths.map(w => `${variants.base}-${w}.webp ${w}w`).join(', ') : undefined,
    sizes: sizes && loading === 'lazy' ? 'auto, ' + sizes : sizes,
    src: `${variants.base}-${variants.widths.at(-1)}.webp`,
  } : { src };

  return (
    <img {...props} loading={loading} decoding="async" {...responsive}
      onError={useVariants ? () => setFailedSource(src) : onError} />
  );
}
