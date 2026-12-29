import { useState } from "react";

/** Keeps the entered values after an error, and the error of each field. */
export function useForm(initial, submit) {
  const [values, setValues] = useState(initial);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  return {
    busy,
    error,
    values,
    setValues,
    field: (name) => ({
      name,
      value: values[name],
      error: error?.fields?.[name],
      onChange: (event) => setValues((v) => ({ ...v, [name]: event.target.value })),
    }),
    async onSubmit(event) {
      event.preventDefault();
      if (busy) return;
      setBusy(true);
      setError(null);
      try {
        await submit(values);
      } catch (problem) {
        setError(problem);
      } finally {
        setBusy(false);
      }
    },
  };
}
