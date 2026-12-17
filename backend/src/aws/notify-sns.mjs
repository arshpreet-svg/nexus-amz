import { SNSClient, PublishCommand, CreateTopicCommand, SubscribeCommand } from '@aws-sdk/client-sns';

export function createResidentNotify(topicPrefix, client = new SNSClient({})) {
  return async function notifyResidents(ward, subject, message) {
    const slug = String(ward).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    await client.send(new PublishCommand({ TopicArn: `${topicPrefix}${slug}`, Subject: subject.slice(0, 99), Message: message }));
  };
}

const slugOf = ward => String(ward).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function createChemistNotify(topicPrefix, client = new SNSClient({})) {
  const arnOf = ward => `${topicPrefix}${slugOf(ward)}`;
  const nameOf = ward => arnOf(ward).split(':').pop();
  return {
    async publish(ward, subject, message) {
      await client.send(new PublishCommand({ TopicArn: arnOf(ward), Subject: subject.slice(0, 99), Message: message }));
    },
    async subscribe(ward, kind, value) {
      const created = await client.send(new CreateTopicCommand({ Name: nameOf(ward) }));
      await client.send(new SubscribeCommand({ TopicArn: created.TopicArn || arnOf(ward), Protocol: kind === 'email' ? 'email' : 'sms', Endpoint: value }));
    }
  };
}

export function createSnsNotify(topicArn, client = new SNSClient({})) {
  return async function notify(subject, message) {
    await client.send(new PublishCommand({ TopicArn: topicArn, Subject: subject.slice(0, 99), Message: message }));
  };
}
