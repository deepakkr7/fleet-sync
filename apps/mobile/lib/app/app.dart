import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import '../data/repositories/fleet_repository.dart';
import '../data/repositories/auth_repository.dart';
import '../view_models/auth_view_model.dart';
import '../view_models/fleet_view_model.dart';
import '../views/fleet_page.dart';
import '../views/login_page.dart';

class FleetSyncApp extends StatelessWidget {
  final AuthRepositoryFactory? authFactory;
  final FleetRepository Function(AuthRepository)? fleetFactory;
  const FleetSyncApp({super.key, this.authFactory, this.fleetFactory});
  @override
  Widget build(BuildContext context) => ChangeNotifierProvider(
    create: (_) => AuthViewModel(create: authFactory),
    child: _App(fleetFactory: fleetFactory ?? FleetRepository.new),
  );
}

class _App extends StatelessWidget {
  final FleetRepository Function(AuthRepository) fleetFactory;
  const _App({required this.fleetFactory});
  @override
  Widget build(BuildContext context) {
    final auth = context.watch<AuthViewModel>();
    final app = MaterialApp(
      // Recreate the navigator on sign-out, disposing every protected route.
      key: ValueKey(auth.authenticated),
      title: 'FleetSync',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff137f6f)),
        useMaterial3: true,
        scaffoldBackgroundColor: const Color(0xfff5f8f7),
        inputDecorationTheme: const InputDecorationTheme(
          border: OutlineInputBorder(),
        ),
      ),
      home: auth.authenticated
          ? ChangeNotifierProvider(
              create: (context) =>
                  FleetViewModel(context.read<FleetRepository>())..start(),
              child: const FleetPage(),
            )
          : const LoginPage(),
    );
    if (!auth.authenticated) return app;
    return Provider<FleetRepository>(
      key: ObjectKey(auth.session),
      create: (_) => fleetFactory(auth.session!),
      dispose: (_, repository) => repository.dispose(),
      child: app,
    );
  }
}
