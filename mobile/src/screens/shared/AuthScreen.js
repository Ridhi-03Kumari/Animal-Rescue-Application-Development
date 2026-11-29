import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import api from '../../services/api';
import { useSession } from '../../context/SessionContext';
import {
  ROLES,
  PUBLIC_AUTH_ROLES,
  ALL_APP_ROLES,
  isPublicAuthRole,
  isInternalRole,
  getPublicAuthRole,
} from '../../constants/roles';
import AppButton from '../../components/AppButton';
import ScreenBackground from '../../components/ScreenBackground';
import ScreenHeader from '../../components/ScreenHeader';
import { Accent } from '../../components/Heading';
import { colors, fonts } from '../../theme';
import { rs, isSmallPhone } from '../../responsive';

const ANIMAL_OPTIONS = [
  { id: 'dog', label: 'Dogs' },
  { id: 'cat', label: 'Cats' },
  { id: 'cattle', label: 'Cattle / Cows' },
  { id: 'bird', label: 'Birds' },
  { id: 'wildlife', label: 'Wildlife / Reptiles' },
];

export default function AuthScreen({ navigation, route }) {
  const insets = useSafeAreaInsets();
  const initialRole = isPublicAuthRole(route.params?.role) ? route.params.role : ROLES.CITIZEN;
  const { signIn } = useSession();
  const [isLogin, setIsLogin] = useState(true);
  const [role, setRole] = useState(initialRole);
  const selectedRoleMeta = getPublicAuthRole(role);

  // Form fields
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [organizationName, setOrganizationName] = useState('');
  const [selectedAnimals, setSelectedAnimals] = useState(['dog', 'cat']);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Coming back from "Forgot password?" after a successful reset: show sign-in with the phone filled in
  const resetAt = route.params?.resetAt;
  useEffect(() => {
    if (!route.params?.resetDone) return;
    setIsLogin(true);
    setErrorMsg('');
    setPassword('');
    if (route.params.phone) setPhone(route.params.phone);
    setSuccessMsg('Password reset successfully. Please sign in with your new password.');
  }, [resetAt]);

  const toggleAnimal = (id) => {
    if (selectedAnimals.includes(id)) {
      if (selectedAnimals.length === 1) return; // Keep at least one
      setSelectedAnimals(selectedAnimals.filter((a) => a !== id));
    } else {
      setSelectedAnimals([...selectedAnimals, id]);
    }
  };

  // The demo accounts depend on the server's mode: the built-in demo store (no database) has Ananya and
  // Rajesh, while a real MongoDB database has the accounts created by `npm run seed`.
  const DEMO_ACCOUNTS = {
    demo: {
      citizen: { phone: '9876543210', password: 'password123', name: 'Ananya Sharma' },
      rescuer: {
        phone: '9845012345',
        password: 'password123',
        name: 'Rajesh Kumar',
        organizationName: 'Bengaluru Animal Rescue Squad',
      },
    },
    mongodb: {
      citizen: { phone: '9888888888', password: 'rescuer123', name: 'Aarav Patel' },
      rescuer: {
        phone: '9876543210',
        password: 'rescuer123',
        name: 'Rahul',
        organizationName: 'Compassion Animal Rescue',
      },
    },
  };

  const handleDemoFill = async (type) => {
    if (!isPublicAuthRole(type)) return;
    setErrorMsg('');
    let mode = 'demo';
    try {
      const health = await api.checkHealth();
      if (health.database === 'mongodb') mode = 'mongodb';
    } catch (e) {
      // server not reachable: fall back to the demo-mode accounts
    }

    const account = DEMO_ACCOUNTS[mode]?.[type];
    if (!account) return;
    setRole(type);
    setPhone(account.phone);
    setPassword(account.password);
    setName(account.name);
    if (type === ROLES.RESCUER) setOrganizationName(account.organizationName);
  };

  const handleSubmit = async () => {
    setErrorMsg('');
    setSuccessMsg('');

    if (!phone || !password) {
      setErrorMsg('Please enter both phone number and password.');
      return;
    }

    if (!isLogin && !name) {
      setErrorMsg('Please enter your full name.');
      return;
    }

    if (!isLogin && !isPublicAuthRole(role)) {
      setErrorMsg('Please select Citizen or Rescuer to create an account.');
      return;
    }

    setLoading(true);
    try {
      let res;
      if (isLogin) {
        res = await api.login(phone, password);
      } else {
        res = await api.register({
          name,
          phone,
          password,
          role,
          organizationName: role === ROLES.RESCUER ? organizationName : undefined,
          animalsHandled: role === ROLES.RESCUER ? selectedAnimals : undefined,
        });
      }

      if (!res.token || !res.user) {
        throw new Error('Unexpected reply from the server. Please try again.');
      }
      if (!ALL_APP_ROLES.includes(res.user.role)) {
        throw new Error('This type of account is not supported in the mobile app.');
      }

      // Authorized internal accounts (coordinator / admin) authenticate server-side without a public UI card.
      // Public accounts must match the selected Citizen or Rescuer portal card.
      if (isLogin && !isInternalRole(res.user.role) && res.user.role !== role) {
        const expectedMeta = getPublicAuthRole(res.user.role);
        throw new Error(
          `This is a ${res.user.role} account. Choose "${expectedMeta.title}" above and sign in again.`
        );
      }

      // Saves the login and switches the app to this role's side
      await signIn(res.token, res.user);
    } catch (err) {
      setErrorMsg(err.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenBackground
      header={
        <ScreenHeader
          size="md"
          compact
          eyebrow="Bengaluru Rescue Network"
          title={
            <>
              {isLogin ? 'Welcome ' : 'Join the '}
              <Accent>{isLogin ? 'back' : 'rescue'}</Accent>
            </>
          }
          subtitle="Connect citizens with swift animal responders across Bengaluru"
        />
      }
      scroll
      keyboardAware
      contentStyle={[
        styles.content,
        { paddingBottom: Math.max(insets.bottom + 24, 36) },
      ]}
    >
      {/* Centered Auth Card */}
      <View style={styles.card}>
        {/* Sign In vs Sign Up Tabs */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tab, isLogin && styles.activeTab]}
            accessibilityRole="button"
            onPress={() => {
              setIsLogin(true);
              setErrorMsg('');
            }}
          >
            <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.tabText, isLogin && styles.activeTabText]}>
              Sign In
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.tab, !isLogin && styles.activeTab]}
            accessibilityRole="button"
            onPress={() => {
              setIsLogin(false);
              if (!isPublicAuthRole(role)) setRole(ROLES.CITIZEN);
              setErrorMsg('');
            }}
          >
            <Text maxFontSizeMultiplier={1.3} numberOfLines={1} style={[styles.tabText, !isLogin && styles.activeTabText]}>
              Create Account
            </Text>
          </TouchableOpacity>
        </View>

        {/* Public Role Selector: Citizen and Rescuer only */}
        <Text maxFontSizeMultiplier={1.3} style={styles.sectionLabel}>Select Your Role:</Text>
        <View style={styles.roleContainer}>
          {PUBLIC_AUTH_ROLES.map((item) => {
            const active = role === item.id;
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.roleCard, active && styles.roleCardActive]}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setRole(item.id)}
              >
                <Text
                  maxFontSizeMultiplier={1.3}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[styles.roleTitle, active && styles.roleTitleActive]}
                >
                  {item.title}
                </Text>
                <Text
                  maxFontSizeMultiplier={1.3}
                  style={[styles.roleSub, active && styles.roleSubActive]}
                >
                  {item.subtitle}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Feedback Messages */}
        {errorMsg ? (
          <View style={styles.errorBox}>
            <Text maxFontSizeMultiplier={1.3} style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        {successMsg ? (
          <View style={styles.successBox}>
            <Text maxFontSizeMultiplier={1.3} style={styles.successText}>{successMsg}</Text>
          </View>
        ) : null}

        {/* Input Fields */}
        {!isLogin && (
          <View style={styles.inputGroup}>
            <Text maxFontSizeMultiplier={1.3} style={styles.label}>Full Name</Text>
            <TextInput maxFontSizeMultiplier={1.3}
              style={styles.input}
              placeholder="e.g. Dr. Priya Sharma"
              placeholderTextColor={colors.soft}
              value={name}
              onChangeText={setName}
            />
          </View>
        )}

        <View style={styles.inputGroup}>
          <Text maxFontSizeMultiplier={1.3} style={styles.label}>Phone Number</Text>
          <TextInput maxFontSizeMultiplier={1.3}
            style={styles.input}
            placeholder="10-digit mobile number"
            placeholderTextColor={colors.soft}
            keyboardType="phone-pad"
            value={phone}
            onChangeText={setPhone}
          />
        </View>

        <View style={styles.inputGroup}>
          <Text maxFontSizeMultiplier={1.3} style={styles.label}>Password</Text>
          <TextInput maxFontSizeMultiplier={1.3}
            style={styles.input}
            placeholder="Enter password"
            placeholderTextColor={colors.soft}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
          />
          {isLogin ? (
            <TouchableOpacity
              style={styles.forgotBtn}
              onPress={() => navigation.navigate('ForgotPassword', { phone })}
              accessibilityRole="button"
            >
              <Text maxFontSizeMultiplier={1.3} style={styles.forgotText}>Forgot password?</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Additional Rescuer-Specific Capabilities (Shown on Sign Up) */}
        {!isLogin && role === ROLES.RESCUER && (
          <View style={styles.rescuerSpecs}>
            <View style={styles.inputGroup}>
              <Text maxFontSizeMultiplier={1.3} style={styles.label}>Organization / NGO Name (Optional)</Text>
              <TextInput maxFontSizeMultiplier={1.3}
                style={styles.input}
                placeholder="e.g. CUPA, CARE, Independent"
                placeholderTextColor={colors.soft}
                value={organizationName}
                onChangeText={setOrganizationName}
              />
            </View>

            <Text maxFontSizeMultiplier={1.3} style={styles.label}>Animals You Can Rescue / Handle:</Text>
            <View style={styles.chipsRow}>
              {ANIMAL_OPTIONS.map((item) => {
                const selected = selectedAnimals.includes(item.id);
                return (
                  <AppButton
                    key={item.id}
                    title={item.label}
                    size="pill"
                    variant={selected ? 'primary' : 'light'}
                    onPress={() => toggleAnimal(item.id)}
                  />
                );
              })}
            </View>
          </View>
        )}

        {/* Submit Button */}
        <AppButton
          title={
            isLogin
              ? `Sign In as ${selectedRoleMeta.ctaLabel}`
              : `Create ${selectedRoleMeta.ctaLabel} Account`
          }
          style={styles.submitBtn}
          onPress={handleSubmit}
          loading={loading}
        />

        {/* Quick Demo Pre-fill Links (development builds only) */}
        {typeof __DEV__ !== 'undefined' && __DEV__ ? (
          <View style={styles.demoBox}>
            <Text maxFontSizeMultiplier={1.3} style={styles.demoLabel}>Demo Quick Logins:</Text>
            <View style={styles.demoButtonsRow}>
              <AppButton
                title="Fill Demo Citizen"
                size="sm"
                variant="light"
                style={styles.demoBtn}
                textStyle={styles.demoBtnText}
                onPress={() => handleDemoFill(ROLES.CITIZEN)}
              />

              <AppButton
                title="Fill Demo Rescuer"
                size="sm"
                variant="light"
                style={styles.demoBtn}
                textStyle={styles.demoBtnText}
                onPress={() => handleDemoFill(ROLES.RESCUER)}
              />
            </View>
          </View>
        ) : null}
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    paddingTop: 16,
    paddingHorizontal: isSmallPhone ? 14 : 20,
    maxWidth: 640,
    width: '100%',
    alignSelf: 'center',
  },
  card: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: isSmallPhone ? 16 : 20,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: colors.deep,
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  tabContainer: {
    flexDirection: 'row',
    backgroundColor: '#EFE9E0',
    borderRadius: 28,
    padding: 5,
    marginBottom: 18,
  },
  tab: {
    flex: 1,
    minHeight: 48,
    paddingHorizontal: 4,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 24,
  },
  activeTab: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCD5CA',
    shadowColor: '#000000',
    shadowOpacity: 0.08,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  tabText: {
    fontFamily: fonts.serif,
    fontSize: isSmallPhone ? 13 : rs(16),
    fontWeight: '700',
    color: colors.muted,
  },
  activeTabText: {
    color: colors.ink,
  },
  sectionLabel: {
    fontSize: rs(14),
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 10,
  },
  roleContainer: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
    marginBottom: 18,
  },
  roleCard: {
    flex: 1,
    minHeight: 88,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 18,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.cream,
  },
  roleCardActive: {
    borderColor: colors.forest,
    backgroundColor: colors.forest,
  },
  roleTitle: {
    fontFamily: fonts.serif,
    fontSize: rs(17),
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 4,
    textAlign: 'center',
  },
  roleTitleActive: {
    color: '#FFFFFF',
  },
  roleSub: {
    fontSize: rs(13),
    color: colors.muted,
    textAlign: 'center',
    lineHeight: rs(18),
  },
  roleSubActive: {
    color: '#CFE0D6',
  },
  errorBox: {
    backgroundColor: '#FFE3E0',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: {
    color: '#B3261E',
    fontSize: rs(14),
    fontWeight: '600',
  },
  successBox: {
    backgroundColor: '#DDF3E2',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  successText: {
    color: '#1F7A3E',
    fontSize: rs(14),
    fontWeight: '600',
  },
  inputGroup: {
    marginBottom: 14,
  },
  label: {
    fontSize: rs(14),
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 6,
  },
  input: {
    minHeight: 52,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    fontSize: rs(16),
    color: colors.ink,
    backgroundColor: colors.cream,
  },
  forgotBtn: {
    alignSelf: 'flex-end',
    minHeight: 44,
    justifyContent: 'center',
    marginTop: 2,
  },
  forgotText: {
    fontSize: rs(14),
    fontWeight: '700',
    color: colors.forest,
    textDecorationLine: 'underline',
  },
  rescuerSpecs: {
    marginTop: 6,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 18,
  },
  submitBtn: {
    marginTop: 6,
    marginBottom: 16,
  },
  demoBox: {
    backgroundColor: colors.cream,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  demoLabel: {
    fontFamily: fonts.serif,
    fontSize: rs(15),
    fontWeight: '700',
    color: colors.forest,
    marginBottom: 10,
  },
  demoButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  demoBtn: {
    flexGrow: 1,
    flexBasis: isSmallPhone ? '100%' : '45%',
    paddingHorizontal: 10,
  },
  demoBtnText: {
    fontSize: rs(13),
  },
});
