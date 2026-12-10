export default function HelpButton({topic, disabled, onOpen}: {topic: string; disabled?: boolean; onOpen: () => void}) {
  return <button type="button" className="help-button" aria-label={`Learn more about ${topic}`} aria-haspopup="dialog" title="Learn more"
    disabled={disabled} onClick={event => {
      event.currentTarget.focus({preventScroll:true});
      onOpen();
    }}>
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 1 1 4 2c-1.2 1-1.5 1.3-1.5 2.5m0 3h.01" />
    </svg>
  </button>;
}
