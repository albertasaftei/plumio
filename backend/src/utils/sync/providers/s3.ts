import { Agent as HttpAgent } from "node:http";
import { Agent as HttpsAgent } from "node:https";
import {
  S3Client,
  PutObjectCommand,
  DeleteObjectCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import {
  createPublicAddressLookup,
  isAllowedHttpUrl,
} from "../../webhook-request.js";
import type { SyncProvider, RemoteFile, S3Credentials } from "../provider.js";
import {
  allowsPrivateSyncEndpoints,
  INVALID_S3_ENDPOINT,
} from "../s3-endpoint.js";

const publicLookup = createPublicAddressLookup();
const publicRequestHandler = {
  httpAgent: new HttpAgent({ keepAlive: true, maxSockets: 50, lookup: publicLookup }),
  httpsAgent: new HttpsAgent({ keepAlive: true, maxSockets: 50, lookup: publicLookup }),
};

export class S3Provider implements SyncProvider {
  private client: S3Client;
  private bucket: string;

  constructor(creds: S3Credentials) {
    const allowPrivate = allowsPrivateSyncEndpoints();
    if (creds.endpoint && !isAllowedHttpUrl(creds.endpoint, allowPrivate)) {
      throw new Error(INVALID_S3_ENDPOINT);
    }

    this.bucket = creds.bucket;
    this.client = new S3Client({
      region: creds.region,
      credentials: {
        accessKeyId: creds.accessKeyId,
        secretAccessKey: creds.secretAccessKey,
      },
      ...(creds.endpoint
        ? { endpoint: new URL(creds.endpoint).href, forcePathStyle: true }
        : {}),
      ...(allowPrivate ? {} : { requestHandler: publicRequestHandler }),
    });

    if (!allowPrivate) {
      this.client.middlewareStack.add(
        (next) => async (args) => {
          // Node skips the agent lookup for IP literals. Check the resolved
          // SDK request too, including endpoints loaded from AWS configuration.
          const { protocol, hostname } = args.request as {
            protocol: string;
            hostname: string;
          };
          if (!isAllowedHttpUrl(`${protocol}//${hostname}`, false)) {
            throw new Error(INVALID_S3_ENDPOINT);
          }
          return next(args);
        },
        { step: "build", name: "validateS3Destination" },
      );
    }
  }

  async upload(remotePath: string, content: Buffer): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: remotePath,
        Body: content,
      }),
    );
  }

  async delete(remotePath: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: remotePath,
      }),
    );
  }

  async list(prefix: string): Promise<RemoteFile[]> {
    const files: RemoteFile[] = [];
    let continuationToken: string | undefined;

    do {
      const response = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.bucket,
          Prefix: prefix,
          ContinuationToken: continuationToken,
        }),
      );

      for (const obj of response.Contents ?? []) {
        if (obj.Key) {
          files.push({ path: obj.Key });
        }
      }

      continuationToken = response.NextContinuationToken;
    } while (continuationToken);

    return files;
  }

  async testConnection(): Promise<void> {
    // List with a limit of 1 to verify credentials + bucket access
    await this.client.send(
      new ListObjectsV2Command({
        Bucket: this.bucket,
        MaxKeys: 1,
      }),
    );
  }
}
