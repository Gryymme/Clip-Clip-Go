import type {ComponentPropsWithoutRef, ReactNode} from 'react';

export default function ToggleSwitch({children, ...props}: Omit<ComponentPropsWithoutRef<'input'>, 'children'|'type'|'role'> & {children: ReactNode}) {
  return <label className="history-switch">
    <input {...props} type="checkbox" role="switch"/>
    <span className="switch-track" aria-hidden="true"/>
    {children}
  </label>;
}
