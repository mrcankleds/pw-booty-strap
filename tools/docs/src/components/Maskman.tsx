import type { ReactNode } from 'react';
import Drawing from '@site/static/img/logo.svg';
import styles from './Maskman.module.css';

interface IMaskmanProps {
    /** Classes for his size and place. */
    readonly className?: string;
    /** What a screen reader says. Leave it out where the words beside him already say it. */
    readonly label?: string;
    /** Greets the visitor once: he leans in, opens his eye and winks. He also loses his green tile. */
    readonly onStage?: boolean;
}

/** Maskman, drawn from `logo.svg`. He stops winking while a mouse is over him, or over his link. */
export default function Maskman({
    className = '',
    label,
    onStage = false,
}: IMaskmanProps): ReactNode {
    return (
        <Drawing
            className={`${styles.maskman} ${onStage ? styles.onStage : ''} ${className}`}
            {...(label === undefined
                ? { 'aria-hidden': true }
                : { role: 'img', 'aria-label': label })}
        />
    );
}
