import { Alert, button, definePage, textInput } from 'pw-booty-strap/pom';

export class LoginPage extends definePage({
    path: '/login',
    sections: {
        form: {
            email: textInput('Email'),
            password: textInput('Password'),
            submit: button('Sign in'),
            error: (root) => new Alert(root.getByRole('alert')),
        },
    },
}) {
    public async signIn(email: string, password: string): Promise<void> {
        await this.form.email.fill(email);
        await this.form.password.fill(password);
        await this.form.submit.click();
    }
}
