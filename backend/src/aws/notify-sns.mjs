import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';

export function createSnsNotify(topicArn, client = new SNSClient({})) {
  return async function notify(subject, message) {
    await client.send(new PublishCommand({ TopicArn: topicArn, Subject: subject.slice(0, 99), Message: message }));
  };
}
