import { createReadStream } from "node:fs";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { AppConfig } from "../config";

export class ObjectStore {
  private readonly client: S3Client;

  constructor(private readonly config: AppConfig) {
    this.client = new S3Client({
      endpoint: config.S3_ENDPOINT,
      region: config.S3_REGION,
      credentials: { accessKeyId: config.S3_ACCESS_KEY_ID, secretAccessKey: config.S3_SECRET_ACCESS_KEY },
    });
  }

  async putFile(objectKey: string, filePath: string, contentType: string, cacheControl: string): Promise<string> {
    await this.client.send(new PutObjectCommand({
      Bucket: this.config.S3_BUCKET,
      Key: objectKey,
      Body: createReadStream(filePath),
      ContentType: contentType,
      CacheControl: cacheControl,
      ServerSideEncryption: "AES256",
    }));
    return `${this.config.MEDIA_PUBLIC_BASE_URL.replace(/\/$/, "")}/${objectKey.split("/").map(encodeURIComponent).join("/")}`;
  }
}
