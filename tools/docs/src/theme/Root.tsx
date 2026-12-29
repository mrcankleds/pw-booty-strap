import type { ReactNode } from 'react';
import Head from '@docusaurus/Head';
import textFont from '@fontsource-variable/atkinson-hyperlegible-next/files/atkinson-hyperlegible-next-latin-wght-normal.woff2';
import headingFont from '@fontsource-variable/bitter/files/bitter-latin-wght-normal.woff2';

/**
 * Surrounds every page. It asks for the two fonts that every page needs at once: the browser would
 * otherwise find them only in the stylesheet, and the text would move when they arrive.
 */
export default function Root({ children }: { readonly children: ReactNode }): ReactNode {
    return (
        <>
            <Head>
                {[textFont, headingFont].map((font) => (
                    <link
                        key={font}
                        rel="preload"
                        href={font}
                        as="font"
                        type="font/woff2"
                        crossOrigin="anonymous"
                    />
                ))}
            </Head>
            {children}
        </>
    );
}
