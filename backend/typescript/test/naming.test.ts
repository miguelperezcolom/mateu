import { describe, expect, test } from "vitest";
import { humanize, humanizeConstant } from "../src/core/naming.js";

describe("names as people read them", () => {
  test("a version or a code stays in one piece, as in Java", () => {
    expect(humanize("tasksV2")).toBe("Tasks V2");
    expect(humanize("s3Bucket")).toBe("S3 bucket");
    expect(humanize("line1")).toBe("Line 1");
    expect(humanize("W1Hotel")).toBe("W1 hotel");
    expect(humanizeConstant("TasksV2")).toBe("Tasks V2");
    expect(humanizeConstant("ROOM1")).toBe("Room 1");
  });
});
