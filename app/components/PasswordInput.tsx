import { useId, useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import styles from "../screens/Auth.module.css";

type Props = Omit<ComponentProps<"input">, "type"> & { label: string };

export function PasswordInput({ label, id, ...props }: Props) {
  const generated = useId();
  const inputId = id ?? generated;
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return (
    <div className={styles.passwordField}>
      <label htmlFor={inputId}>{label}</label>
      <div className={styles.passwordControl}>
        <input {...props} id={inputId} type={visible ? "text" : "password"} />
        <button
          type="button"
          aria-label={(visible ? "Ẩn " : "Hiện ") + label.toLowerCase()}
          aria-controls={inputId}
          onClick={() => setVisible((value) => !value)}
          className={styles.passwordToggle}
        >
          <Icon aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
