import type {ComponentPropsWithoutRef} from 'react';
import Icon from './Icon';

export default function RemoveButton({label, ...props}: Omit<ComponentPropsWithoutRef<'button'>, 'children' | 'className'> & {label:string}) {
  return <button {...props} type="button" className="button button-secondary button-destructive button-icon" aria-label={label} title={label}><Icon name="trash" /></button>;
}
