import { sendMessageI, responseMessageI } from '../messageInterface';
import { requestInterface } from './requestInterface';

export const requestApi: requestInterface = {
  async xhr(method, url) {
    if (typeof requestApi.sendMessage !== 'undefined') {
      return requestApi.sendMessage({ name: 'xhr', method, url }).then(xhr => {
        if (!xhr) throw new Error('No response from the extension background. Please try again.');
        if (xhr.status === 429) throw new Error('Rate limit: please try again later.');
        if (xhr.status === 0) throw new Error(xhr.responseText);
        return xhr;
      });
    }
    throw 'Could not send xhr';
  },

  async sendMessage(message: sendMessageI): Promise<any> {
    return new Promise((resolve, reject) => {
      chrome.runtime.sendMessage(message, function (response: responseMessageI) {
        // Notification messages intentionally do not send a response.
        if (chrome.runtime.lastError && message.name === 'xhr') {
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        resolve(response);
      });
    });
  },

  notification(options) {
    this.sendMessage({
      name: 'notification',
      options,
    });
  },
  database(call, param) {
    return this.sendMessage({
      name: 'database',
      options: {
        call,
        param,
      },
    });
  },
};
