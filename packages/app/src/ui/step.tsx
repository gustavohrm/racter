import { IconButton } from "./icon-button";

interface StepProps {
  icon: string;
  label: string;
  isOff: boolean;
  onClick: () => void;
}

/** One way through a few versions. It keeps the focus at either end, where a disabled button would drop it. */
export function Step({ icon, label, isOff, onClick }: StepProps) {
  return (
    <IconButton
      icon={icon}
      label={label}
      tip=""
      aria-disabled={isOff}
      onClick={() => {
        if (!isOff) {
          onClick();
        }
      }}
    />
  );
}
