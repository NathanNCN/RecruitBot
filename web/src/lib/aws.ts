import {
  S3Client,
  PutObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  DeleteObjectsCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { SQSClient, SendMessageCommand } from "@aws-sdk/client-sqs";

function baseAws() {
  const endpoint = (process.env.AWS_ENDPOINT_URL || "").trim() || undefined;
  const accessKeyId = process.env.AWS_ACCESS_KEY_ID || "";
  const secretAccessKey = process.env.AWS_SECRET_ACCESS_KEY || "";

  return {
    region: process.env.AWS_REGION || "us-east-1",
    ...(accessKeyId && secretAccessKey
      ? {
          credentials: {
            accessKeyId,
            secretAccessKey,
          },
        }
      : {}),
    ...(endpoint
      ? {
          endpoint,
          forcePathStyle: true as const,
        }
      : {}),
  };
}

export function s3(): S3Client {
  return new S3Client({
    ...baseAws(),
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export function sqs(): SQSClient {
  return new SQSClient(baseAws());
}

export function bucketName(): string {
  return process.env.S3_BUCKET || "recruitbot-resumes";
}

export async function ensureBucket(): Promise<void> {
  if (!(process.env.AWS_ENDPOINT_URL || "").trim()) {
    return;
  }
  const client = s3();
  const Bucket = bucketName();
  try {
    await client.send(new HeadBucketCommand({ Bucket }));
  } catch {
    try {
      await client.send(new CreateBucketCommand({ Bucket }));
    } catch {
      // LocalStack race / already exists
    }
  }
}

export async function presignUpload(key: string, contentType: string): Promise<string> {
  await ensureBucket();
  const command = new PutObjectCommand({
    Bucket: bucketName(),
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(s3(), command, { expiresIn: 60 * 15 });
}

export async function enqueueResumeJob(payload: {
  application_id: string;
  job_id: string;
  resume_id: string;
  s3_key: string;
}): Promise<void> {
  const QueueUrl = process.env.SQS_RESUME_QUEUE_URL;
  if (!QueueUrl) {
    throw new Error("SQS_RESUME_QUEUE_URL is not set");
  }
  await sqs().send(
    new SendMessageCommand({
      QueueUrl,
      MessageBody: JSON.stringify(payload),
    }),
  );
}

export async function deleteS3Objects(keys: string[]): Promise<void> {
  const unique = [...new Set(keys.map((k) => k.trim()).filter(Boolean))];
  if (!unique.length) return;

  const client = s3();
  const Bucket = bucketName();
  // S3 DeleteObjects accepts up to 1000 keys per call
  for (let i = 0; i < unique.length; i += 1000) {
    const chunk = unique.slice(i, i + 1000);
    await client.send(
      new DeleteObjectsCommand({
        Bucket,
        Delete: {
          Objects: chunk.map((Key) => ({ Key })),
          Quiet: true,
        },
      }),
    );
  }
}
