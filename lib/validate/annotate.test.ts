import { expect, it } from "vitest";
import { annotateLines } from "./annotate";

it("annotateLines tags elements with their start line and skips fragments", () => {
  const code = `export default function A() {
  return <>
    <Card className="p-4">
      <Button onClick={() => 1} />
    </Card>
  </>
}`;
  expect(annotateLines(code)).toBe(`export default function A() {
  return <>
    <Card data-dso-line="3" className="p-4">
      <Button data-dso-line="4" onClick={() => 1} />
    </Card>
  </>
}`);
});
