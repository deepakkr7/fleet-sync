import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../view_models/auth_view_model.dart';

class LoginPage extends StatefulWidget {
  const LoginPage({super.key});
  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  AuthViewModel get model => context.read<AuthViewModel>();
  final form = GlobalKey<FormState>();
  final address = TextEditingController(
    text: const String.fromEnvironment(
      'API_URL',
      defaultValue: 'https://api.example.com',
    ),
  );
  final email = TextEditingController(), password = TextEditingController();
  bool get busy => model.busy;
  String? get error => model.error;
  Future<void> login() async {
    if (!form.currentState!.validate()) return;
    await model.login(address.text, email.text, password.text);
    if (mounted) password.clear();
  }

  @override
  void dispose() {
    address.dispose();
    email.dispose();
    password.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    context.watch<AuthViewModel>();
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(28),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Form(
                key: form,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Icon(
                      Icons.sensors,
                      size: 52,
                      color: Color(0xff137f6f),
                    ),
                    const SizedBox(height: 20),
                    Text(
                      'FleetSync',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.headlineLarge,
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Your fleet, wherever you are.',
                      textAlign: TextAlign.center,
                    ),
                    const SizedBox(height: 36),
                    TextFormField(
                      controller: address,
                      decoration: const InputDecoration(
                        labelText: 'API address',
                      ),
                      keyboardType: TextInputType.url,
                      validator: (v) =>
                          Uri.tryParse(v ?? '')?.host.isNotEmpty == true
                          ? null
                          : 'Enter an API URL',
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: email,
                      decoration: const InputDecoration(labelText: 'Email'),
                      keyboardType: TextInputType.emailAddress,
                      validator: (v) =>
                          (v ?? '').contains('@') ? null : 'Enter your email',
                    ),
                    const SizedBox(height: 16),
                    TextFormField(
                      controller: password,
                      decoration: const InputDecoration(labelText: 'Password'),
                      obscureText: true,
                      enableSuggestions: false,
                      autocorrect: false,
                      validator: (v) => (v ?? '').length >= 12
                          ? null
                          : 'Use at least 12 characters',
                      onFieldSubmitted: (_) {
                        if (!busy) login();
                      },
                    ),
                    if (error != null)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 16),
                        child: Text(
                          error!,
                          style: TextStyle(
                            color: Theme.of(context).colorScheme.error,
                          ),
                        ),
                      ),
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: busy ? null : login,
                      child: Text(busy ? 'Signing in…' : 'Sign in'),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Create an account in the web dashboard. Provisioning and commands require an administrator account.',
                      textAlign: TextAlign.center,
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
