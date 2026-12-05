export const signatureNoticeDuration = 3_000;
export const signatureNoticeExit = 180;

export function unsupportedNotice(
  show:() => void,
  exit:() => void,
  hide:() => void,
  schedule = setTimeout,
  cancel = clearTimeout,
) {
  let hold:ReturnType<typeof setTimeout> | undefined;
  let leaving:ReturnType<typeof setTimeout> | undefined;
  function clear() {
    cancel(hold);
    cancel(leaving);
    hold = leaving = undefined;
  }
  return {
    display() {
      clear();
      show();
      hold = schedule(() => {
        exit();
        leaving = schedule(hide, signatureNoticeExit);
      }, signatureNoticeDuration);
    },
    dispose() {
      clear();
      hide();
    },
  };
}
