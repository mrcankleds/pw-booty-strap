import { button, definePage, textInput } from 'pw-booty-strap/pom';
import { DELIVERY_URL } from '../../env.js';

export class CourierLoginPage extends definePage({
    // A page of the second site: a full address, because `baseURL` is the shop's.
    path: `${DELIVERY_URL}/login`,
    sections: {
        form: {
            courier: textInput('Courier number'),
            pin: textInput('PIN'),
            submit: button('Start shift'),
        },
    },
}) {
    public async signIn(courier: string, pin: string): Promise<void> {
        await this.form.courier.fill(courier);
        await this.form.pin.fill(pin);
        await this.form.submit.click();
    }
}
