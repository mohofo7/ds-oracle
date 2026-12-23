import { expect, it } from "vitest";
import { statesIn } from "./states";

const body = `if (state === "loading") return null; if (state === "empty") return null; if (state === "error") return null; return null`;

it.each([
  ["a default function", `export default function A({ state = "ready" }: { state?: "ready" | "loading" | "empty" | "error" }) { ${body} }`],
  ["an exported name", `function A({ state }: Props) { ${body} }\nexport default A`],
  ["an arrow function", `const A = ({ state }: Props) => { ${body} }\nexport default A`],
  ["a renamed prop", `export default ({ state: view }: Props) => { ${body} }`],
])("finds the states of %s", (_name, code) => {
  expect(statesIn(code)).toEqual(["loading", "empty", "error"]);
});

it("lists only the states the code names", () => {
  expect(statesIn(`export default function A({ state }: P) { return state === "loading" ? null : null }`)).toEqual(["loading"]);
});

it.each([
  ["a component without props", `export default function A() { const [state] = useState("loading"); return null }`],
  ["a state prop on another component", `function Row({ state }: P) { return state === "error" ? null : null }\nexport default function A() { return <Row state="error" /> }`],
  ["broken code", `export default function A({ state`],
])("finds none in %s", (_name, code) => {
  expect(statesIn(code)).toEqual([]);
});
