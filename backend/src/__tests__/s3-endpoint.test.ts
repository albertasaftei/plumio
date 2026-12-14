import { lookup } from "node:dns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { S3Provider } from "../utils/sync/providers/s3.js";
import {
  INVALID_S3_ENDPOINT,
  isAllowedS3Endpoint,
} from "../utils/sync/s3-endpoint.js";

vi.mock("node:dns", () => ({ lookup: vi.fn() }));

const credentials = {
  accessKeyId: "access-key",
  secretAccessKey: "secret-key",
  bucket: "test-bucket",
  region: "us-east-1",
};

beforeEach(() => {
  vi.stubEnv("ALLOW_PRIVATE_SYNC_ENDPOINTS", undefined);
  vi.mocked(lookup).mockReset();
});

afterEach(() => vi.unstubAllEnvs());

describe("S3 endpoint policy", () => {
  it.each(["http://10.0.0.1", "http://[::1]", "http://169.254.169.254"])(
    "rejects a private endpoint in new and saved credentials",
    async (endpoint) => {
      await expect(isAllowedS3Endpoint(endpoint)).resolves.toBe(false);
      expect(() => new S3Provider({ ...credentials, endpoint })).toThrow(
        INVALID_S3_ENDPOINT,
      );
    },
  );

  it("allows private endpoints only with the explicit operator setting", async () => {
    vi.stubEnv("ALLOW_PRIVATE_SYNC_ENDPOINTS", "true");
    await expect(isAllowedS3Endpoint("http://10.0.0.1")).resolves.toBe(true);
    await expect(isAllowedS3Endpoint("ftp://10.0.0.1")).resolves.toBe(false);
    expect(() => new S3Provider({ ...credentials, endpoint: "http://10.0.0.1" }))
      .not.toThrow();
  });

  it("checks DNS again when the SDK opens a socket", async () => {
    vi.mocked(lookup)
      .mockImplementationOnce((_hostname, _options, callback) => {
        callback(null, [{ address: "93.184.216.34", family: 4 }]);
      })
      .mockImplementation((_hostname, _options, callback) => {
        callback(null, [{ address: "10.0.0.1", family: 4 }]);
      });

    const endpoint = "https://storage.example";
    await expect(isAllowedS3Endpoint(endpoint)).resolves.toBe(true);
    await expect(new S3Provider({ ...credentials, endpoint }).testConnection())
      .rejects.toMatchObject({ code: "EACCES" });
    expect(lookup).toHaveBeenCalledTimes(2);
  });
});
