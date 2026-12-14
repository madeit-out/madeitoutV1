import usePageTitle from "../hooks/usePageTitle";
import SignIn from "../components/SignIn";
import AuthLayout from "../components/AuthLayout";

export default function SigninPage() {
  usePageTitle("Sign in");
  return (
    <AuthLayout>
      <SignIn />
    </AuthLayout>
  );
}
